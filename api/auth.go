package main

import (
	"net/http"

	"github.com/clerk/clerk-sdk-go/v2"
	clerkhttp "github.com/clerk/clerk-sdk-go/v2/http"
)

// verifySession checks the "Authorization: Bearer <token>" header against
// Clerk's signing keys and, when valid, puts the session claims in the
// request context. Invalid tokens get a JSON 401.
var verifySession = clerkhttp.WithHeaderAuthorization(
	clerkhttp.AuthorizationFailureHandler(http.HandlerFunc(unauthorized)),
)

// requireUser only lets requests with a valid Clerk session through.
// Handlers behind it can call userID(r).
func requireUser(next http.HandlerFunc) http.Handler {
	return verifySession(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, ok := clerk.SessionClaimsFromContext(r.Context()); !ok {
			unauthorized(w, r)
			return
		}
		next(w, r)
	}))
}

// userID returns the signed-in Clerk user ID (e.g. "user_2abc..."), or ""
// outside requireUser.
func userID(r *http.Request) string {
	claims, ok := clerk.SessionClaimsFromContext(r.Context())
	if !ok {
		return ""
	}
	return claims.Subject
}

func unauthorized(w http.ResponseWriter, _ *http.Request) {
	writeError(w, http.StatusUnauthorized, "sign in required")
}
