package main

import (
	"context"
	"log"
	"net/http"
	"os"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/awslabs/aws-lambda-go-api-proxy/httpadapter"
	"github.com/clerk/clerk-sdk-go/v2"
)

func main() {
	ctx := context.Background()
	cfg, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		log.Fatalf("load aws config: %v", err)
	}

	// Used to fetch Clerk's public keys for verifying session tokens.
	clerk.SetKey(requireEnv("CLERK_SECRET_KEY"))

	s3Client := s3.NewFromConfig(cfg)
	srv := &Server{
		ddb:           dynamodb.NewFromConfig(cfg),
		s3:            s3Client,
		presign:       s3.NewPresignClient(s3Client),
		usersTable:    requireEnv("USERS_TABLE_NAME"),
		handlesTable:  requireEnv("HANDLES_TABLE_NAME"),
		messagesTable: requireEnv("MESSAGES_TABLE_NAME"),
		bucket:        requireEnv("IMAGES_BUCKET"),
	}
	handler := srv.Routes()

	if os.Getenv("AWS_LAMBDA_FUNCTION_NAME") != "" {
		lambda.Start(httpadapter.NewV2(handler).ProxyWithContext)
		return
	}

	addr := ":8080"
	log.Printf("listening on http://localhost%s", addr)
	log.Fatal(http.ListenAndServe(addr, handler))
}

func requireEnv(key string) string {
	v := os.Getenv(key)
	if v == "" {
		log.Fatalf("missing required env var %s", key)
	}
	return v
}
