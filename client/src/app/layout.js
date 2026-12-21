import "./globals.css";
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
        <RealtimeNotifications>{children}</RealtimeNotifications>
      </body>
    </html>
  );
}
