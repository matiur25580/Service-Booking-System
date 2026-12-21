# API Documentation

Base URL: `http://localhost:5000/api/v1`

All endpoints return JSON. Authentication uses short-lived bearer access tokens; refresh tokens are HttpOnly cookies.

## Health

### GET /health

Returns API availability, process uptime, timestamp, and MongoDB connection state.

## Authentication

### POST /auth/register

Creates a customer or provider account. Public registration cannot assign the admin role.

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

Send the refresh cookie with the request. The server revokes the used refresh session and issues a replacement refresh cookie and access token. Clients should serialize refresh attempts to avoid concurrent use of the same token.

### POST /auth/logout

Revokes the refresh session associated with the cookie and clears the cookie.

### GET /auth/me

Requires `Authorization: Bearer <access-token>` and returns the authenticated user's public profile.

## Categories

### GET /categories

Public. Returns active categories ordered by name.

### POST /categories

Admin only.

```json
{ "name": "Home Plumbing", "description": "Repairs and installations." }
```

The category slug is generated from its name.

### PATCH /categories/:id

Admin only. Accepts one or both of `name` and `description`. Changing the name regenerates the slug.

### DELETE /categories/:id

Admin only. Soft-deactivates a category. The request returns HTTP 409 while active or pending-review services still depend on it.

## Services

### GET /services

Public. Only approved (`active`) services are returned.

Query parameters:

| Parameter | Meaning |
| --- | --- |
| q | Text search across title and description |
| category | Category slug |
| providerId | Filter by provider ObjectId |
| minPrice / maxPrice | Inclusive price range |
| currency | Three-letter currency code; required for price filters and price sorting |
| page | 1-based page number; defaults to 1 |
| limit | Results per page; defaults to 12 and is capped at 50 |
| sort | `newest`, `price_asc`, or `price_desc` |

Example: `GET /services?q=pipe%20repair&category=home-plumbing&minPrice=300&maxPrice=1500&currency=INR&page=1&limit=12`

The response includes `data.services` and `data.pagination` (`page`, `limit`, `total`, `totalPages`). Price sorting/filtering requires a currency to avoid comparing unlike currencies.

### GET /services/:id

Public. Returns details only when the service is active.

### GET /services/mine

Provider only. Returns the authenticated provider's own listings, including pending-review and rejected listings.

### POST /services

Provider only. Creates a listing with `title`, `description`, `categoryId`, `priceAmount`, `durationMinutes`, and optional `currency` and `images`. New listings enter `pending_review` and are not public until approved.

### PATCH /services/:id

Owning provider only. Updates supplied fields. The database query scopes the record by both service ID and authenticated provider ID. Every provider edit returns the listing to `pending_review` and clears any prior rejection reason.

### DELETE /services/:id

Owning provider only. Soft-deactivates the listing; the record is retained for history.

### PATCH /services/:id/moderation

Admin only.

Approve:

```json
{ "status": "active" }
```

Reject:

```json
{ "status": "rejected", "rejectionReason": "Please provide clearer service details." }
```

A rejection reason is mandatory. An inactive category cannot be used to publish a service.

## Cookie and browser integration

- Cookie name: `refreshToken`
- HttpOnly: enabled
- SameSite: Strict in development; None + Secure in production for separately hosted frontend/API.
- Cookie path: `/api/v1/auth`
- Refresh session lifetime: 7 days
- Browser requests must use `credentials: "include"` (or Axios `withCredentials: true`).
- CORS allows the exact frontend origin configured by `CLIENT_URL`.
- Refresh and logout require the trusted frontend Origin.

## Roles and security

- Roles: `customer`, `provider`, `admin`.
- Admin accounts must be provisioned through a trusted administrative process.
- Passwords are hashed with bcryptjs.
- Refresh tokens are random opaque values; only SHA-256 hashes are stored.
- Protected routes use `authenticate`; role-restricted routes additionally use `authorize(...roles)`.
- Keep access tokens in memory rather than localStorage.
- Production deployments must use HTTPS and a unique, high-entropy `JWT_ACCESS_SECRET`.

## Error responses

Validation errors return HTTP 400 with field-level details. Invalid credentials or expired tokens return HTTP 401. Insufficient role permissions return HTTP 403. Missing resources return HTTP 404. Conflicts such as duplicate records or category deactivation constraints return HTTP 409.
