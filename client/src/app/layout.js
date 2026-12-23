import "./globals.css";
import { AuthProvider } from "../components/auth/AuthProvider";
import RealtimeNotifications from "../components/realtime/RealtimeNotifications";

export const metadata = {
  title: {
    default: "Service Booking",
    template: "%s | Service Booking"
  },
  description:
    "Discover trusted local professionals and book services at a time that works for you."
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <RealtimeNotifications>{children}</RealtimeNotifications>
        </AuthProvider>
      </body>
    </html>
  );
}
