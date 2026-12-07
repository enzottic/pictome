package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
	"github.com/clerk/clerk-sdk-go/v2/user"
)

// Handles are lowercase letters, numbers and underscores, 3-20 characters.
var handlePattern = regexp.MustCompile(`^[a-z0-9_]{3,20}$`)

// Handles nobody can claim, so they can't be used to impersonate the app.
var reservedHandles = map[string]bool{
	"admin": true, "api": true, "help": true, "me": true,
	"pictome": true, "support": true, "system": true,
}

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

	items := []types.TransactWriteItem{
		// 0: reserve the new handle, failing if someone already has it.
		{Put: &types.Put{
			TableName: &s.handlesTable,
			Item: map[string]types.AttributeValue{
				"handle": str(handle),
				"userId": str(uid),
			},
			ConditionExpression: aws.String("attribute_not_exists(handle)"),
		}},
	}

	// 1: write the profile, failing if it changed since we read it
	profilePut := &types.Put{TableName: &s.usersTable, Item: profileItem}
	if current == nil {
		profilePut.ConditionExpression = aws.String("attribute_not_exists(userId)") // only insert if userID does not already exist
	} else {
		profilePut.ConditionExpression = aws.String("handle = :old")
		profilePut.ExpressionAttributeValues = map[string]types.AttributeValue{":old": str(current.Handle)}
	}
	items = append(items, types.TransactWriteItem{Put: profilePut})

	// 2: release the old handle, if there was one.
	if current != nil {
		items = append(items, types.TransactWriteItem{Delete: &types.Delete{
			TableName: &s.handlesTable,
			Key: map[string]types.AttributeValue{
				"handle": str(current.Handle),
			},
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

	// write to the clerk user
	_, err = user.Update(ctx, uid, &user.UpdateParams{Username: new(handle)})
	if err != nil {
		log.Printf("sync handle to clerk username: %v", err)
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
		TableName: &s.usersTable,
		Key: map[string]types.AttributeValue{
			"userId": str(uid),
		},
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

func (s *Server) lookupHandle(ctx context.Context, handle string) (string, error) {
	if !handlePattern.MatchString(handle) {
		return "", nil
	}

	out, err := s.ddb.GetItem(ctx, &dynamodb.GetItemInput{
		TableName: &s.handlesTable,
		Key: map[string]types.AttributeValue{
			"handle": str(handle),
		},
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
