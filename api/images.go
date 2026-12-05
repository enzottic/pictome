package main

import (
	"fmt"
	"net/http"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/oklog/ulid/v2"
)

const (
	maxImageBytes   = 1_000_000 // 1 MiB
	uploadURLExpiry = 5 * time.Minute
	imageURLExpiry  = 15 * time.Minute

	// later will be partitioned per inbox (PK=INBOX#<userId>)
	imagesPK = "IMAGES"
)

// Image is stored at PK=IMAGES, SK=<ulid>. ULIDs sort by time, so querying
// the partition in reverse gives newest first. The PNG itself is in S3.
type Image struct {
	ID        string    `dynamodbav:"id" json:"id"`
	S3Key     string    `dynamodbav:"s3Key" json:"-"`
	CreatedAt time.Time `dynamodbav:"createdAt" json:"createdAt"`
	URL       string    `dynamodbav:"-" json:"url,omitempty"`
}

func (s *Server) handleCreateImage(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Size int64 `json:"size"`
	}

	if !decodeJSON(w, r, &req) {
		return
	}

	if req.Size <= 0 || req.Size > maxImageBytes {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("size must be 1-%d bytes", maxImageBytes))
		return
	}

	ctx := r.Context()
	img := Image{ID: ulid.Make().String(), CreatedAt: time.Now().UTC()}
	img.S3Key = "images/" + img.ID + ".png"

	item, err := attributevalue.MarshalMap(img)
	if err != nil {
		internalError(w, err)
		return
	}

	item["PK"] = str(imagesPK)
	item["SK"] = str(img.ID)
	if _, err := s.ddb.PutItem(ctx, &dynamodb.PutItemInput{TableName: &s.table, Item: item}); err != nil {
		internalError(w, err)
		return
	}

	// Signing ContentType and ContentLength means S3 rejects the upload unless
	// the browser sends exactly those values, which enforces the size limit.
	upload, err := s.presign.PresignPutObject(ctx, &s3.PutObjectInput{
		Bucket:        &s.bucket,
		Key:           &img.S3Key,
		ContentType:   aws.String("image/png"),
		ContentLength: aws.Int64(req.Size),
	}, s3.WithPresignExpires(uploadURLExpiry))
	if err != nil {
		internalError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"id":        img.ID,
		"uploadUrl": upload.URL,
		"method":    upload.Method,
		"headers":   map[string]string{"Content-Type": "image/png"},
	})
}

func (s *Server) handleListImages(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	out, err := s.ddb.Query(ctx, &dynamodb.QueryInput{
		TableName:                 &s.table,
		KeyConditionExpression:    aws.String("PK = :pk"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": str(imagesPK)},
		ScanIndexForward:          aws.Bool(false), // newest first
		Limit:                     aws.Int32(50),
	})
	if err != nil {
		internalError(w, err)
		return
	}

	images := []Image{}
	if err := attributevalue.UnmarshalListOfMaps(out.Items, &images); err != nil {
		internalError(w, err)
		return
	}

	for i := range images {
		if images[i].URL, err = s.imageURL(r, images[i].S3Key); err != nil {
			internalError(w, err)
			return
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{"images": images})
}

func (s *Server) handleGetImage(w http.ResponseWriter, r *http.Request) {
	out, err := s.ddb.GetItem(r.Context(), &dynamodb.GetItemInput{
		TableName: &s.table,
		Key: map[string]types.AttributeValue{
			"PK": str(imagesPK),
			"SK": str(r.PathValue("id")),
		},
	})
	if err != nil {
		internalError(w, err)
		return
	}

	if out.Item == nil {
		writeError(w, http.StatusNotFound, "image not found")
		return
	}

	var img Image
	if err := attributevalue.UnmarshalMap(out.Item, &img); err != nil {
		internalError(w, err)
		return
	}

	if img.URL, err = s.imageURL(r, img.S3Key); err != nil {
		internalError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, img)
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

func str(v string) types.AttributeValue { return &types.AttributeValueMemberS{Value: v} }
