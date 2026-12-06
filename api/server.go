package main

import (
	"encoding/json"
	"log"
	"net/http"
	"time"

	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

type Server struct {
	ddb           *dynamodb.Client
	s3            *s3.Client
	presign       *s3.PresignClient
	usersTable    string
	handlesTable  string
	messagesTable string
	bucket        string
}

// Routes keep the /api prefix because CloudFront forwards the full path.
func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	// Signed-in user (Clerk): profile, handle and their own inbox.
	mux.Handle("GET /api/me", requireUser(s.handleGetMe))
	mux.Handle("PUT /api/me/handle", requireUser(s.handleSetHandle))
	mux.Handle("GET /api/me/messages", requireUser(s.handleListMessages))
	mux.Handle("GET /api/me/messages/{id}", requireUser(s.handleGetMessage))
	mux.Handle("DELETE /api/me/messages/{id}", requireUser(s.handleDeleteMessage))

	// Public: anyone with an inbox link can check it exists and leave a drawing.
	mux.HandleFunc("GET /api/inbox/{handle}", s.handleGetInbox)
	mux.HandleFunc("POST /api/inbox/{handle}/messages", s.handleCreateMessage)

	return logRequests(mux)
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s (%s)", r.Method, r.URL.Path, time.Since(start).Round(time.Millisecond))
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func internalError(w http.ResponseWriter, err error) {
	log.Printf("internal error: %v", err)
	writeError(w, http.StatusInternalServerError, "internal error")
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return false
	}
	return true
}
