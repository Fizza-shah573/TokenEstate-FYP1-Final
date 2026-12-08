import React, { useEffect } from "react";
import { Routes, Route, useLocation, Navigate } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import Navbar from "./components/Navbar/Navbar";
import Footer from "./components/Footer/Footer";
import PrivateRoute from "./components/PrivateRoute/PrivateRoute";

import Home from "./pages/Home/Home";
import PropertyDetail from "./pages/PropertyDetail/PropertyDetail";
import AdminLogin from "./pages/AdminLogin/AdminLogin";
import AdminRegister from "./pages/AdminRegister/AdminRegister";
import AdminDashboard from "./pages/AdminDashboard/AdminDashboard";
import AddProperty from "./pages/AddProperty/AddProperty";
import EditProperty from "./pages/EditProperty/EditProperty";
import VerifyOtp from "./pages/VerifyOtp/VerifyOtp";
import Profile from "./pages/Profile/Profile";
import AdminVerifications from "./pages/AdminVerifications/AdminVerifications";
import NotFound from "./pages/NotFound/NotFound";

// Login / signup pages use their own full-screen layout (no navbar/footer)
const AUTH_ROUTES = ["/login", "/register", "/verify-otp"];

function App() {
  const location = useLocation();
  const isAuthPage = AUTH_ROUTES.includes(location.pathname);

  // Scroll to top on every page change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="app-shell">
      {!isAuthPage && <Navbar />}

      <main className={`main-content ${isAuthPage ? "no-nav" : ""}`}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<Home />} />
          <Route path="/property/:id" element={<PropertyDetail />} />

          {/* Login (admin, investors, property owners), sign-up, 2-factor code */}
          <Route path="/login" element={<AdminLogin />} />
          <Route path="/register" element={<AdminRegister />} />
          <Route path="/verify-otp" element={<VerifyOtp />} />
          {/* Old links */}
          <Route path="/admin/login" element={<Navigate to="/login" replace />} />
          <Route path="/admin/register" element={<Navigate to="/register" replace />} />

          {/* Admin protected */}
          <Route
            path="/admin/dashboard"
            element={
              <PrivateRoute role="admin">
                <AdminDashboard />
              </PrivateRoute>
            }
          />
          <Route
            path="/admin/edit-property/:id"
            element={
              <PrivateRoute role="admin">
                <EditProperty />
              </PrivateRoute>
            }
          />

          <Route
            path="/admin/verifications"
            element={
              <PrivateRoute role="admin">
                <AdminVerifications />
              </PrivateRoute>
            }
          />

          {/* The portfolio page was removed: holdings and transaction history live
              on the profile now. Old links and bookmarks land there rather than 404. */}
          <Route path="/investor/connect" element={<Navigate to="/profile" replace />} />
          <Route path="/investor/dashboard" element={<Navigate to="/profile" replace />} />

          {/* Investor & property owner profile (role switch, wallet, owner listings) */}
          <Route
            path="/profile"
            element={
              <PrivateRoute role="user">
                <Profile />
              </PrivateRoute>
            }
          />

          {/* Property owner listings (admin verifies them before they go public) */}
          <Route
            path="/owner/add-property"
            element={
              <PrivateRoute role="user" accountType="owner">
                <AddProperty />
              </PrivateRoute>
            }
          />
          <Route
            path="/owner/edit-property/:id"
            element={
              <PrivateRoute role="user" accountType="owner">
                <EditProperty />
              </PrivateRoute>
            }
          />

          {/* Unknown routes: say so rather than silently redirecting */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      {!isAuthPage && <Footer />}

      <ToastContainer
        position="top-right"
        autoClose={4000}
        newestOnTop
        closeOnClick
        pauseOnHover
        theme="dark"
      />
    </div>
  );
}

export default App;
