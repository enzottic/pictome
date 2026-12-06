package main

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/oklog/ulid/v2"
)

const (
	maxImageBytes   = 1_000_000 // 1 MB
	uploadURLExpiry = 5 * time.Minute
	imageURLExpiry  = 15 * time.Minute
)

type Message struct {
	ID        string    `dynamodbav:"id" json:"id"`
	UserId    string    `dynamodbav:"userId" json:"userId"` // user that this message is in the inbox of
	S3Key     string    `dynamodbav:"s3Key" json:"-"`
	CreatedAt time.Time `dynamodbav:"createdAt" json:"createdAt"`
	URL       string    `dynamodbav:"-" json:"url,omitempty"`
}

// handleCreateMessage is public: anyone with the link can leave a drawing.
// It records the message and returns a presigned URL that the browser uploads
// the PNG to directly.
func (s *Server) handleCreateMessage(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Size int64 `json:"size"` // exact byte size of the PNG
	}

	if !decodeJSON(w, r, &req) {
		return
	}

	if req.Size <= 0 || req.Size > maxImageBytes {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("size must be 1-%d bytes", maxImageBytes))
		return
	}

	ctx := r.Context()
	owner, err := s.lookupHandle(ctx, strings.ToLower(r.PathValue("handle")))
	if err != nil {
		internalError(w, err)
		return
	}
	if owner == "" {
		writeError(w, http.StatusNotFound, "no inbox with that handle")
		return
	}

	msg := Message{ID: ulid.Make().String(), UserId: owner, CreatedAt: time.Now().UTC()}
	msg.S3Key = "inbox/" + owner + "/" + msg.ID + ".png"

	item, err := attributevalue.MarshalMap(msg)
	if err != nil {
		internalError(w, err)
		return
	}

	if _, err := s.ddb.PutItem(ctx, &dynamodb.PutItemInput{TableName: &s.messagesTable, Item: item}); err != nil {
		internalError(w, err)
		return
	}

	// Signing ContentType and ContentLength means S3 rejects the upload unless
	// the browser sends exactly those values, which enforces the size limit.
	upload, err := s.presign.PresignPutObject(ctx, &s3.PutObjectInput{
		Bucket:        &s.bucket,
		Key:           &msg.S3Key,
		ContentType:   aws.String("image/png"),
		ContentLength: aws.Int64(req.Size),
	}, s3.WithPresignExpires(uploadURLExpiry))
	if err != nil {
		internalError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"id":        msg.ID,
		"uploadUrl": upload.URL,
		"method":    upload.Method,
		"headers":   map[string]string{"Content-Type": "image/png"},
	})
}

func (s *Server) handleListMessages(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	out, err := s.ddb.Query(ctx, &dynamodb.QueryInput{
		TableName:              &s.messagesTable,
		KeyConditionExpression: aws.String("userId = :uid"),
		ExpressionAttributeValues: map[string]types.AttributeValue{
			":uid": str(userID(r)),
		},
		ScanIndexForward: aws.Bool(false), // newest first
		Limit:            aws.Int32(50),
	})
	if err != nil {
		internalError(w, err)
		return
	}

	messages := []Message{}
	if err := attributevalue.UnmarshalListOfMaps(out.Items, &messages); err != nil {
		internalError(w, err)
		return
	}

	for i := range messages {
		if messages[i].URL, err = s.imageURL(r, messages[i].S3Key); err != nil {
			internalError(w, err)
			return
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{"messages": messages})
}

func (s *Server) handleGetMessage(w http.ResponseWriter, r *http.Request) {
	out, err := s.ddb.GetItem(r.Context(), &dynamodb.GetItemInput{
		TableName: &s.messagesTable,
		Key: map[string]types.AttributeValue{
			"id":     str(r.PathValue("id")),
			"userId": str(userID(r)),
		},
	})
	if err != nil {
		internalError(w, err)
		return
	}
	if out.Item == nil {
		writeError(w, http.StatusNotFound, "message not found")
		return
	}

	var msg Message
	if err := attributevalue.UnmarshalMap(out.Item, &msg); err != nil {
		internalError(w, err)
		return
	}
	if msg.URL, err = s.imageURL(r, msg.S3Key); err != nil {
		internalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, msg)
}

func (s *Server) handleDeleteMessage(w http.ResponseWriter, r *http.Request) {
	out, err := s.ddb.DeleteItem(r.Context(), &dynamodb.DeleteItemInput{
		TableName: &s.messagesTable,
		Key: map[string]types.AttributeValue{
			"id":     str(r.PathValue("id")),
			"userId": str(userID(r)),
		},
		ReturnValues: types.ReturnValueAllOld,
	})
	if err != nil {
		internalError(w, err)
		return
	}
	if out.Attributes == nil {
		writeError(w, http.StatusNotFound, "message not found")
		return
	}

	var msg Message
	if err := attributevalue.UnmarshalMap(out.Attributes, &msg); err != nil {
		internalError(w, err)
		return
	}

	if _, err := s.s3.DeleteObject(r.Context(), &s3.DeleteObjectInput{
		Bucket: &s.bucket,
		Key:    &msg.S3Key,
	}); err != nil {
		internalError(w, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// imageURL creates a presigned GET URL, so the private bucket can be read
// for a limited time.
func (s *Server) imageURL(r *http.Request, key string) (string, error) {
	req, err := s.presign.PresignGetObject(r.Context(), &s3.GetObjectInput{
		Bucket: &s.bucket,
		Key:    &key,
	}, s3.WithPresignExpires(imageURLExpiry))
	if err != nil {
		return "", err
	}
	return req.URL, nil
}
