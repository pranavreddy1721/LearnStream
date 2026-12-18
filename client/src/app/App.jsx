import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Spinner } from "@/components/common/Spinner";
import { MainLayout } from "@/components/layout/MainLayout";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { ThemeProvider } from "@/features/theme/ThemeProvider";
import { HomePage } from "./HomePage";
import { NotFoundPage } from "./NotFoundPage";

function lazyNamed(loader, exportName) {
  return lazy(() => loader().then((module) => ({ default: module[exportName] })));
}

const DashboardPage = lazyNamed(() => import("@/features/auth/DashboardPage"), "DashboardPage");
const ForgotPasswordPage = lazyNamed(
  () => import("@/features/auth/ForgotPasswordPage"),
  "ForgotPasswordPage"
);
const LoginPage = lazyNamed(() => import("@/features/auth/LoginPage"), "LoginPage");
const RegisterPage = lazyNamed(() => import("@/features/auth/RegisterPage"), "RegisterPage");
const ResetPasswordPage = lazyNamed(
  () => import("@/features/auth/ResetPasswordPage"),
  "ResetPasswordPage"
);
const SecurityDashboardPage = lazyNamed(
  () => import("@/features/auth/SecurityDashboardPage"),
  "SecurityDashboardPage"
);
const VerifyEmailPage = lazyNamed(
  () => import("@/features/auth/VerifyEmailPage"),
  "VerifyEmailPage"
);
const VerifyLoginOtpPage = lazyNamed(
  () => import("@/features/auth/VerifyLoginOtpPage"),
  "VerifyLoginOtpPage"
);
const CourseDetailPage = lazyNamed(
  () => import("@/features/courses/CourseDetailPage"),
  "CourseDetailPage"
);
const CoursesPage = lazyNamed(() => import("@/features/courses/CoursesPage"), "CoursesPage");
const MyLearningPage = lazyNamed(
  () => import("@/features/courses/MyLearningPage"),
  "MyLearningPage"
);
const HelpPage = lazyNamed(() => import("@/features/help/HelpPage"), "HelpPage");
const CoursePlayerPage = lazyNamed(
  () => import("@/features/player/CoursePlayerPage"),
  "CoursePlayerPage"
);
const BillingPage = lazyNamed(() => import("@/features/subscriptions/BillingPage"), "BillingPage");
const PlansPage = lazyNamed(() => import("@/features/subscriptions/PlansPage"), "PlansPage");
const DownloadsPage = lazyNamed(
  () => import("@/features/downloads/DownloadsPage"),
  "DownloadsPage"
);
const AdminModerationPage = lazyNamed(
  () => import("@/features/admin/AdminModerationPage"),
  "AdminModerationPage"
);
const MeetingsLobbyPage = lazyNamed(
  () => import("@/features/meetings/MeetingsLobbyPage"),
  "MeetingsLobbyPage"
);
const MeetingRoomPage = lazyNamed(
  () => import("@/features/meetings/MeetingRoomPage"),
  "MeetingRoomPage"
);

function RouteLoader() {
  return (
    <div className="flex min-h-[280px] items-center justify-center">
      <Spinner label="Loading page..." />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <BrowserRouter>
          <MainLayout>
            <Suspense fallback={<RouteLoader />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/courses" element={<CoursesPage />} />
                <Route
                  path="/my-learning"
                  element={
                    <ProtectedRoute requireVerified>
                      <MyLearningPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/help" element={<HelpPage />} />
                <Route path="/plans" element={<PlansPage />} />
                <Route
                  path="/downloads"
                  element={
                    <ProtectedRoute requireVerified>
                      <DownloadsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/meetings"
                  element={
                    <ProtectedRoute requireVerified>
                      <MeetingsLobbyPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/meetings/:meetingId"
                  element={
                    <ProtectedRoute requireVerified>
                      <MeetingRoomPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/billing"
                  element={
                    <ProtectedRoute requireVerified>
                      <BillingPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/courses/:slug" element={<CourseDetailPage />} />
                <Route
                  path="/courses/:slug/learn"
                  element={
                    <ProtectedRoute requireVerified>
                      <CoursePlayerPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/courses/:slug/learn/:lessonId"
                  element={
                    <ProtectedRoute requireVerified>
                      <CoursePlayerPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/verify-login-otp" element={<VerifyLoginOtpPage />} />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/security"
                  element={
                    <ProtectedRoute requireVerified>
                      <SecurityDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/moderation"
                  element={
                    <ProtectedRoute requireVerified requireAdmin>
                      <AdminModerationPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </MainLayout>
        </BrowserRouter>
      </ThemeProvider>
    </AuthProvider>
  );
}
