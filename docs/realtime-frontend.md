# Frontend real-time booking notifications

The Next.js app mounts `RealtimeNotifications` from the root layout. It listens for the authenticated Socket.IO events:

- `booking:created`
- `booking:status_updated`

## Configuration

Copy `client/.env.example` to `client/.env.local` and set `NEXT_PUBLIC_API_URL` to the backend origin. For local development this is usually `http://localhost:5000`.

## Connect after login

The access token must remain in memory. After a successful login response, pass the access token to the session helper:

```js
import { setRealtimeAccessToken } from "@/lib/realtime-session";

// After login succeeds:
setRealtimeAccessToken(data.accessToken);

// On logout or when the in-memory access token is cleared:
setRealtimeAccessToken(null);
```

The login and logout screens are not yet implemented in this repository, so this helper is the integration point for that future auth UI. Do not persist the access token in localStorage or sessionStorage.

## Connection state

Components can read connection status with:

```js
import { useRealtimeConnection } from "@/components/realtime/RealtimeNotifications";

const { connectionState } = useRealtimeConnection();
// connected | disconnected | reconnecting | error
```

The notification surface displays the latest five booking events and allows users to dismiss them. The socket server authenticates each connection and assigns the socket to the verified user's private room; the browser never supplies a room name.

## Deployment

Configure `NEXT_PUBLIC_API_URL` to the deployed API origin. Configure the backend `CLIENT_URL` to the deployed frontend origin and allow the Socket.IO transport through the hosting platform. Because the backend uses JWT authentication, users must reconnect after their access token is refreshed by calling `setRealtimeAccessToken` with the new token.
