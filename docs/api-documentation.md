# API Documentation

Base URL: `http://localhost:5000/api/v1`

All responses use JSON except the refresh-token cookie, which is HttpOnly and is not readable by browser JavaScript.

## Health

### GET /health

Returns API availability, process uptime, timestamp, and MongoDB connection state.

## Authentication

### POST /auth/register

Creates a customer or provider account. The public API never accepts `admin` as a role.

Request:

```json
{
  "name": "Alex Morgan",
  "email": "alex@example.com",
  "password": "a-strong-password",
  "role": "customer"
}
```

Role is optional and defaults to `customer`. Password must contain at least 8 characters.

### POST /auth/login

Request:

```json
{
  "email": "alex@example.com",
  "password": "a-strong-password"
}
```

Returns an access token in JSON and sets a refresh token in an HttpOnly cookie.

### POST /auth/refresh

Send the refresh cookie with the request. The server revokes the used refresh session and issues a replacement refresh cookie and access token. This is refresh-token rotation; clients should serialize refresh attempts to avoid concurrent use of the same token.

### POST /auth/logout

Revokes the refresh session associated with the cookie and clears the cookie. The client should also discard its in-memory access token.

### GET /auth/me

Requires:

```http
Authorization: Bearer <access-token>
```

Returns the authenticated user's public profile.

## Cookie and browser integration

- Cookie name: `refreshToken`
- HttpOnly: enabled
- SameSite: Strict in development; None + Secure in production to support a separately hosted frontend/API.
- Secure: enabled in production
- Cookie path: `/api/v1/auth`
- Refresh session lifetime: 7 days
- Browser requests must use `credentials: "include"` (or Axios `withCredentials: true`).
- CORS must allow the exact frontend origin configured by `CLIENT_URL`.
- Refresh and logout requests must include that exact `Origin`; the API rejects missing or untrusted origins as a CSRF defense.

## Roles and security

- Roles: `customer`, `provider`, `admin`.
- Public registration may select only customer or provider.
- Admin accounts must be provisioned through a trusted administrative process, never through public registration.
- Passwords are hashed with bcryptjs before storage.
- Access tokens are short-lived JWTs. Refresh tokens are random opaque values; only their SHA-256 hashes are stored.
- Refresh tokens rotate on use and can be revoked on logout.
- Protected routes must use `authenticate`; role-restricted routes must additionally use `authorize(...roles)`.
- Do not store access tokens in localStorage. Keep them in memory and obtain a new one through the refresh endpoint when needed.
- Production deployments must use HTTPS and a unique, high-entropy `JWT_ACCESS_SECRET`.

## Error responses

Validation errors return HTTP 400 with field-level details. Invalid credentials or expired tokens return HTTP 401. Insufficient role permissions return HTTP 403. Duplicate email returns HTTP 409.
