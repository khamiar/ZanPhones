import "bootstrap/dist/css/bootstrap.min.css";
import "./App.css";
import "./skeleton.css";
import "./cart.css";
import "./checkout-detail.css";

import { BrowserRouter, Routes, Route } from "react-router-dom";

import MainLayout from "./layouts/MainLayout";

import HomePage from "./pages/HomePage";
import ProductsPage from "./pages/ProductsPage";
import CartPage from "./pages/CartPage";
import ProductDetailsPage from "./pages/ProductDetailsPage";
import CheckoutPage from "./pages/CheckoutPage";
import LoginPage from "./pages/LoginPage";
import StaffDashboardPage from "./pages/StaffDashboardPage";
import StaffManagementPage from "./pages/StaffManagementPage";
import StaffDetailsPage from "./pages/StaffDetailsPage";
import StaffCreatePage from "./pages/StaffCreatePage";
import StaffEditPage from "./pages/StaffEditPage";
import InventoryPage from "./pages/InventoryPage";
import ProtectedRoute from "./components/ProtectedRoute";
import {
  canAccessStaffManagement,
  canCreateStaff,
  canManageStaff,
} from "./utils/permissions";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        {/* Main application layout */}
        <Route element={<MainLayout />}>
          <Route path="/" element={<HomePage />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<StaffDashboardPage />} />
            <Route path="/dashboard/inventory" element={<InventoryPage />} />
            <Route element={<ProtectedRoute authorize={canAccessStaffManagement} />}>
              <Route path="/dashboard/staff" element={<StaffManagementPage />} />
            </Route>
            <Route element={<ProtectedRoute authorize={canManageStaff} />}>
              <Route path="/dashboard/staff/:id" element={<StaffDetailsPage />} />
              <Route path="/dashboard/staff/:id/edit" element={<StaffEditPage />} />
            </Route>
            <Route element={<ProtectedRoute authorize={canCreateStaff} />}>
              <Route path="/dashboard/staff/new" element={<StaffCreatePage />} />
            </Route>
          </Route>

          <Route path="/products" element={<ProductsPage />} />
          <Route path="/products/:id" element={<ProductDetailsPage />} />

          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
