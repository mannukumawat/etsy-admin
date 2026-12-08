import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AdminLayout, AuthLayout, RequireAdmin } from '@/layouts/AdminLayout';
import { RouteError } from '@/pages/NotFoundPage';

const LoginPage = lazy(() => import('@/pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const ProductsPage = lazy(() => import('@/pages/products/ProductsPage'));
const ProductEditorPage = lazy(() => import('@/pages/products/ProductEditorPage'));
const CategoriesPage = lazy(() => import('@/pages/CategoriesPage'));
const InventoryPage = lazy(() => import('@/pages/InventoryPage'));
const OrdersPage = lazy(() => import('@/pages/orders/OrdersPage'));
const PaymentRecoveriesPage = lazy(() => import('@/pages/orders/PaymentRecoveriesPage'));
const OrderDetailPage = lazy(() => import('@/pages/orders/OrderDetailPage'));
const CustomersPage = lazy(() => import('@/pages/customers/CustomersPage'));
const CustomerDetailPage = lazy(() => import('@/pages/customers/CustomerDetailPage'));
const CouponsPage = lazy(() => import('@/pages/CouponsPage'));
const SalesPage = lazy(() => import('@/pages/SalesPage'));
const OffersPage = lazy(() => import('@/pages/OffersPage'));
const AttributesPage = lazy(() => import('@/pages/AttributesPage'));
const ReviewsPage = lazy(() => import('@/pages/ReviewsPage'));
const ContactsPage = lazy(() => import('@/pages/ContactsPage'));
const HelpPage = lazy(() => import('@/pages/HelpPage'));
const ReturnsPage = lazy(() => import('@/pages/returns/ReturnsPage'));
const ReturnDetailPage = lazy(() => import('@/pages/returns/ReturnDetailPage'));
const ExchangesPage = lazy(() => import('@/pages/exchanges/ExchangesPage'));
const ExchangeDetailPage = lazy(() => import('@/pages/exchanges/ExchangeDetailPage'));
const TranslationsPage = lazy(() => import('@/pages/TranslationsPage'));
const HomepageContentPage = lazy(() => import('@/pages/content/HomepageContentPage'));
const PagesListPage = lazy(() => import('@/pages/content/PagesListPage'));
const PageEditorPage = lazy(() => import('@/pages/content/PageEditorPage'));
const MediaPage = lazy(() => import('@/pages/MediaPage'));
const NavLinksPage = lazy(() => import('@/pages/NavLinksPage'));
const CollectionsListPage = lazy(() => import('@/pages/collections/CollectionsListPage'));
const CollectionEditorPage = lazy(() => import('@/pages/collections/CollectionEditorPage'));
const StoreSettingsPage = lazy(() => import('@/pages/settings/StoreSettingsPage'));
const ShippingSettingsPage = lazy(() => import('@/pages/settings/ShippingSettingsPage'));
const TaxSettingsPage = lazy(() => import('@/pages/settings/TaxSettingsPage'));
const ProfilesPoliciesPage = lazy(() => import('@/pages/settings/ProfilesPoliciesPage'));
const CurrencySettingsPage = lazy(() => import('@/pages/settings/CurrencySettingsPage'));
const LanguagesSettingsPage = lazy(() => import('@/pages/settings/LanguagesSettingsPage'));
const RegionsSettingsPage = lazy(() => import('@/pages/settings/RegionsSettingsPage'));
const LocalizationSettingsPage = lazy(() => import('@/pages/settings/LocalizationSettingsPage'));
const EmailTemplatesPage = lazy(() => import('@/pages/settings/EmailTemplatesPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));
const NotificationsPage = lazy(() => import('@/pages/notifications/NotificationsPage'));
const WalletDetailPage = lazy(() => import('@/pages/wallet/WalletDetailPage'));

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    element: (
      <RequireAdmin>
        <AdminLayout />
      </RequireAdmin>
    ),
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <Navigate to="/dashboard" replace /> },
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '/products', element: <ProductsPage /> },
      { path: '/products/new', element: <ProductEditorPage /> },
      { path: '/products/:id/edit', element: <ProductEditorPage /> },
      { path: '/categories', element: <CategoriesPage /> },
      { path: '/attributes', element: <AttributesPage /> },
      { path: '/inventory', element: <InventoryPage /> },
      { path: '/orders', element: <OrdersPage /> },
      { path: '/orders/:id', element: <OrderDetailPage /> },
      { path: '/orders/payment-recoveries', element: <PaymentRecoveriesPage /> },
      { path: '/customers', element: <CustomersPage /> },
      { path: '/customers/:id', element: <CustomerDetailPage /> },
      { path: '/sales', element: <SalesPage /> },
      { path: '/offers', element: <OffersPage /> },
      { path: '/coupons', element: <CouponsPage /> },
      { path: '/reviews', element: <ReviewsPage /> },
      { path: '/contacts', element: <ContactsPage /> },
      { path: '/help-center', element: <HelpPage /> },
      { path: '/returns', element: <ReturnsPage /> },
      { path: '/returns/:id', element: <ReturnDetailPage /> },
      { path: '/exchanges', element: <ExchangesPage /> },
      { path: '/exchanges/:id', element: <ExchangeDetailPage /> },
      { path: '/notifications', element: <NotificationsPage /> },
      { path: '/wallet/:customerId', element: <WalletDetailPage /> },
      { path: '/content/homepage', element: <HomepageContentPage /> },
      { path: '/content/pages', element: <PagesListPage /> },
      { path: '/content/pages/:key', element: <PageEditorPage /> },
      { path: '/media', element: <MediaPage /> },
      { path: '/navigation', element: <NavLinksPage /> },
      { path: '/collections', element: <CollectionsListPage /> },
      { path: '/translations', element: <TranslationsPage /> },
      { path: '/collections/new', element: <CollectionEditorPage /> },
      { path: '/collections/:id/edit', element: <CollectionEditorPage /> },
      { path: '/settings', element: <Navigate to="/settings/store" replace /> },
      { path: '/settings/store', element: <StoreSettingsPage /> },
      { path: '/settings/shipping', element: <ShippingSettingsPage /> },
      { path: '/settings/tax', element: <TaxSettingsPage /> },
      { path: '/settings/profiles', element: <ProfilesPoliciesPage /> },
      { path: '/settings/currencies', element: <CurrencySettingsPage /> },
      { path: '/settings/languages', element: <LanguagesSettingsPage /> },
      { path: '/settings/regions', element: <RegionsSettingsPage /> },
      { path: '/settings/localization', element: <LocalizationSettingsPage /> },
      { path: '/settings/email-templates', element: <EmailTemplatesPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
