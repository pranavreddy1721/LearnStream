import { Navigate, useLocation } from "react-router-dom";
import { Spinner } from "@/components/common/Spinner";
import { useAuth } from "@/features/auth/useAuth";

export function ProtectedRoute({ children, requireVerified = false, requireAdmin = false }) {
  const { user, initializing, isAuthenticated } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Checking your session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requireVerified && !user?.isEmailVerified) {
    return (
      <Navigate
        to="/verify-email"
        replace
        state={{ email: user.email, from: location.pathname }}
      />
    );
  }

  if (requireAdmin && user?.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
