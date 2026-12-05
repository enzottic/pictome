package main

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

// Handles are lowercase letters, numbers and underscores, 3-20 characters.
var handlePattern = regexp.MustCompile(`^[a-z0-9_]{3,20}$`)

// Handles nobody can claim, so they can't be used to impersonate the app.
var reservedHandles = map[string]bool{
	"admin": true, "api": true, "help": true, "me": true,
	"pictome": true, "support": true, "system": true,
}

// Profile is stored at PK=USER#<userId>, SK=PROFILE. It only exists once the
// user has claimed a handle.
//
// The handle itself is reserved by a second item, PK=HANDLE#<handle>,
// SK=HANDLE, holding the user ID. That item is how a link like /u/tyler finds
// the right inbox, and its "must not already exist" condition is what stops
// two people from claiming the same handle.
type Profile struct {
	UserID    string    `dynamodbav:"userId" json:"userId"`
	Handle    string    `dynamodbav:"handle" json:"handle"`
	CreatedAt time.Time `dynamodbav:"createdAt" json:"createdAt"`
}

// handleGetMe returns the signed-in user. handle is null until they claim one.
func (s *Server) handleGetMe(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	p, err := s.getProfile(r.Context(), uid)
	if err != nil {
		internalError(w, err)
		return
	}

	var handle *string
	if p != nil {
		handle = &p.Handle
	}
	writeJSON(w, http.StatusOK, map[string]any{"userId": uid, "handle": handle})
}

func (s *Server) handleSetHandle(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Handle string `json:"handle"`
	}

	if !decodeJSON(w, r, &req) {
		return
	}

	handle := strings.ToLower(strings.TrimSpace(req.Handle))
	if !handlePattern.MatchString(handle) {
		writeError(w, http.StatusBadRequest, "handle must be 3-20 characters: a-z, 0-9 and _")
		return
	}
	if reservedHandles[handle] {
		writeError(w, http.StatusConflict, "that handle is taken")
		return
	}

	ctx := r.Context()
	uid := userID(r)
	current, err := s.getProfile(ctx, uid)
	if err != nil {
		internalError(w, err)
		return
	}

	if current != nil && current.Handle == handle {
		writeJSON(w, http.StatusOK, current)
		return
	}

	p := Profile{UserID: uid, Handle: handle, CreatedAt: time.Now().UTC()}
	if current != nil {
		p.CreatedAt = current.CreatedAt
	}

	profileItem, err := attributevalue.MarshalMap(p)
	if err != nil {
		internalError(w, err)
		return
	}

	profileItem["PK"] = str("USER#" + uid)
	profileItem["SK"] = str("PROFILE")

	// All of these succeed together or none of them happen.
	items := []types.TransactWriteItem{
		// 0: reserve the new handle, failing if someone already has it.
		{Put: &types.Put{
			TableName: &s.table,
			Item: map[string]types.AttributeValue{
				"PK":     str("HANDLE#" + handle),
				"SK":     str("HANDLE"),
				"userId": str(uid),
			},
			ConditionExpression: aws.String("attribute_not_exists(PK)"),
		}},
	}

	// 1: write the profile, failing if it changed since we read it (for
	// example, two tabs claiming handles at the same time).
	profilePut := &types.Put{TableName: &s.table, Item: profileItem}
	if current == nil {
		profilePut.ConditionExpression = aws.String("attribute_not_exists(PK)")
	} else {
		profilePut.ConditionExpression = aws.String("handle = :old")
		profilePut.ExpressionAttributeValues = map[string]types.AttributeValue{":old": str(current.Handle)}
	}
	items = append(items, types.TransactWriteItem{Put: profilePut})

	// 2: release the old handle, if there was one.
	if current != nil {
		items = append(items, types.TransactWriteItem{Delete: &types.Delete{
			TableName: &s.table,
			Key:       key("HANDLE#"+current.Handle, "HANDLE"),
		}})
	}

	_, err = s.ddb.TransactWriteItems(ctx, &dynamodb.TransactWriteItemsInput{TransactItems: items})
	var canceled *types.TransactionCanceledException
	switch {
	case errors.As(err, &canceled):
		// Reasons line up with items; item 0 failing means the handle is taken.
		if len(canceled.CancellationReasons) > 0 && aws.ToString(canceled.CancellationReasons[0].Code) == "ConditionalCheckFailed" {
			writeError(w, http.StatusConflict, "that handle is taken")
			return
		}
		writeError(w, http.StatusConflict, "your profile changed while saving, please try again")
		return
	case err != nil:
		internalError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, p)
}

// handleGetInbox lets anyone check that an inbox exists before drawing for it.
func (s *Server) handleGetInbox(w http.ResponseWriter, r *http.Request) {
	handle := strings.ToLower(r.PathValue("handle"))
	uid, err := s.lookupHandle(r.Context(), handle)
	if err != nil {
		internalError(w, err)
		return
	}

	if uid == "" {
		writeError(w, http.StatusNotFound, "no inbox with that handle")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"handle": handle})
}

// getProfile returns the user's profile, or nil if they haven't claimed a
// handle yet. It uses a strongly consistent read so a handle that was just
// claimed is always seen.
func (s *Server) getProfile(ctx context.Context, uid string) (*Profile, error) {
	out, err := s.ddb.GetItem(ctx, &dynamodb.GetItemInput{
		TableName:      &s.table,
		Key:            key("USER#"+uid, "PROFILE"),
		ConsistentRead: aws.Bool(true),
	})
	if err != nil || out.Item == nil {
		return nil, err
	}
	var p Profile
	if err := attributevalue.UnmarshalMap(out.Item, &p); err != nil {
		return nil, err
	}
	return &p, nil
}

// lookupHandle returns the user ID that owns a handle, or "" if no one does.
func (s *Server) lookupHandle(ctx context.Context, handle string) (string, error) {
	if !handlePattern.MatchString(handle) {
		return "", nil // can't exist, so skip the database call
	}
	out, err := s.ddb.GetItem(ctx, &dynamodb.GetItemInput{
		TableName: &s.table,
		Key:       key("HANDLE#"+handle, "HANDLE"),
	})
	if err != nil || out.Item == nil {
		return "", err
	}
	var item struct {
		UserID string `dynamodbav:"userId"`
	}
	err = attributevalue.UnmarshalMap(out.Item, &item)
	return item.UserID, err
}

func str(v string) types.AttributeValue { return &types.AttributeValueMemberS{Value: v} }

func key(pk, sk string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"PK": str(pk), "SK": str(sk)}
}
