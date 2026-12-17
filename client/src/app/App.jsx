import { BrowserRouter, Route, Routes } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { ThemeProvider } from "@/features/theme/ThemeProvider";
import { DashboardPage } from "@/features/auth/DashboardPage";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { RegisterPage } from "@/features/auth/RegisterPage";
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage";
import { SecurityDashboardPage } from "@/features/auth/SecurityDashboardPage";
import { VerifyEmailPage } from "@/features/auth/VerifyEmailPage";
import { VerifyLoginOtpPage } from "@/features/auth/VerifyLoginOtpPage";
import { CourseDetailPage } from "@/features/courses/CourseDetailPage";
import { CoursesPage } from "@/features/courses/CoursesPage";
import { MyLearningPage } from "@/features/courses/MyLearningPage";
import { HelpPage } from "@/features/help/HelpPage";
import { CoursePlayerPage } from "@/features/player/CoursePlayerPage";
import { BillingPage } from "@/features/subscriptions/BillingPage";
import { PlansPage } from "@/features/subscriptions/PlansPage";
import { DownloadsPage } from "@/features/downloads/DownloadsPage";
import { AdminModerationPage } from "@/features/admin/AdminModerationPage";
import { MeetingsLobbyPage } from "@/features/meetings/MeetingsLobbyPage";
import { MeetingRoomPage } from "@/features/meetings/MeetingRoomPage";
import { HomePage } from "./HomePage";
import { NotFoundPage } from "./NotFoundPage";

export function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <BrowserRouter>
          <MainLayout>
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
          </MainLayout>
        </BrowserRouter>
      </ThemeProvider>
    </AuthProvider>
  );
}
