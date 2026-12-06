#!/usr/bin/env bash
# Run pictome locally: the Go API on :8080 and the Vite dev server, together.
#
# The API talks to the real deployed DynamoDB table and S3 bucket in
# us-east-2 (names come from the stack's outputs), and gets the Clerk secret
# key from .env.local. Vite forwards /api/* to the API (see vite.config.ts).
#
# Usage:  npm run dev:all     (or ./scripts/dev.sh)
# Stop:   Ctrl-C stops both.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REGION="us-east-2"
STACK="InfraStack"
API_PORT=8080
ENV_FILE="$ROOT/.env.local"

die() {
	printf 'dev: %b\n' "$*" >&2
	exit 1
}

# 1. AWS credentials. SSO sessions expire after a few hours.
if ! aws sts get-caller-identity --region "$REGION" >/dev/null 2>&1; then
	die "AWS credentials are missing or expired. Run: aws sso login"
fi

# 2. Table and bucket names, from the deployed stack's outputs.
stack_output() {
	aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" \
		--query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
USERS_TABLE_NAME="$(stack_output UsersTableName)"
HANDLES_TABLE_NAME="$(stack_output HandlesTableName)"
MESSAGES_TABLE_NAME="$(stack_output MessagesTableName)"
IMAGES_BUCKET="$(stack_output ImagesBucketName)"
for value in "$USERS_TABLE_NAME" "$HANDLES_TABLE_NAME" "$MESSAGES_TABLE_NAME" "$IMAGES_BUCKET"; do
	if [[ -z "$value" || "$value" == "None" ]]; then
		die "couldn't read the table and bucket names from stack $STACK in $REGION. Has it been deployed?"
	fi
done

# 3. Clerk secret key from .env.local. Only that one line is read; the file
#    isn't executed. Surrounding quotes are removed if present.
[[ -f "$ENV_FILE" ]] || die "missing $ENV_FILE"
line="$(grep -E '^CLERK_SECRET_KEY=' "$ENV_FILE" | tail -n 1 || true)"
CLERK_SECRET_KEY="$(printf '%s' "${line#CLERK_SECRET_KEY=}" | tr -d '\r' | sed -E "s/^[\"']//; s/[\"']$//")"
[[ -n "$CLERK_SECRET_KEY" ]] || die "CLERK_SECRET_KEY isn't set in .env.local"

# 4. Don't start if something (e.g. an older API) already has the port.
if lsof -nP -iTCP:"$API_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
	die "port $API_PORT is already in use:\n$(lsof -nP -iTCP:"$API_PORT" -sTCP:LISTEN)"
fi

# 5. Build the API into a temp folder. Running the built binary (rather than
#    `go run`) means there's a single process to stop afterwards.
BIN_DIR="$(mktemp -d)"
API_PID=""
cleanup() {
	if [[ -n "$API_PID" ]]; then kill "$API_PID" 2>/dev/null || true; fi
	rm -rf "$BIN_DIR"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

echo "dev: building Go API..."
(cd "$ROOT/api" && go build -o "$BIN_DIR/api" .) || die "Go build failed (see errors above)"

# 6. Start the API with its settings, prefixing its log lines with [api].
#    These variables are only given to the API, not to Vite.
echo "dev: users=$USERS_TABLE_NAME  handles=$HANDLES_TABLE_NAME  messages=$MESSAGES_TABLE_NAME"
echo "dev: bucket=$IMAGES_BUCKET  region=$REGION"
USERS_TABLE_NAME="$USERS_TABLE_NAME" \
	HANDLES_TABLE_NAME="$HANDLES_TABLE_NAME" \
	MESSAGES_TABLE_NAME="$MESSAGES_TABLE_NAME" \
	IMAGES_BUCKET="$IMAGES_BUCKET" \
	CLERK_SECRET_KEY="$CLERK_SECRET_KEY" \
	AWS_REGION="$REGION" \
	"$BIN_DIR/api" > >(awk '{ print "[api] " $0; fflush() }') 2>&1 &
API_PID=$!

# 7. Wait until the API answers, so the first page load doesn't hit a dead proxy.
for _ in $(seq 1 50); do
	if curl -fs "http://localhost:$API_PORT/api/health" >/dev/null; then break; fi
	kill -0 "$API_PID" 2>/dev/null || die "the API exited during startup (see [api] lines above)"
	sleep 0.2
done
curl -fs "http://localhost:$API_PORT/api/health" >/dev/null || die "the API didn't respond on :$API_PORT"
echo "dev: API ready on http://localhost:$API_PORT"

# 8. Vite in the foreground. Ctrl-C stops it, then cleanup stops the API.
cd "$ROOT"
npm run dev
