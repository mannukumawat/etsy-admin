import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { HelpCircle, X } from 'lucide-react';
import { cn } from '@/utils/misc';

type Tip = { title: string; body: string };
type PageTip = { heading: string; tips: Tip[] };

const TIPS: { pattern: RegExp; tip: PageTip }[] = [
  {
    pattern: /^\/dashboard/,
    tip: {
      heading: 'Dashboard',
      tips: [
        { title: 'Revenue & orders', body: 'Shows total revenue, order count and new customers for the selected time period.' },
        { title: 'Recent orders', body: 'Quick view of the latest orders. Click any order to open its detail page.' },
        { title: 'Low stock alerts', body: 'Products whose stock has dropped below your configured threshold appear here.' },
        { title: 'Date filter', body: 'Switch between Today, Last 7 days, Last 30 days and custom ranges at the top of the page.' },
      ],
    },
  },
  {
    pattern: /^\/products\/[^/]+\/edit/,
    tip: {
      heading: 'Product Editor',
      tips: [
        { title: 'Tabs', body: 'The editor is split into 7 tabs. Fill Photo & Video and Item Details first — they are required to activate a product.' },
        { title: 'Save draft vs Activate', body: '"Save draft" saves without publishing. "Save & activate" makes the product live on your store.' },
        { title: 'SKU', body: 'Each variant needs a unique SKU. Click the refresh icon next to the SKU field to auto-generate one.' },
        { title: 'Variants', body: 'Use Item Options to add size or colour variations. Each variant gets its own price, stock and SKU.' },
        { title: 'URL slug', body: 'Auto-generated from the product name. Avoid changing it after publishing — existing links will break.' },
      ],
    },
  },
  {
    pattern: /^\/products/,
    tip: {
      heading: 'Products',
      tips: [
        { title: 'Adding a product', body: 'Click "+ Add product" to open the product editor. Fill all required fields before activating.' },
        { title: 'Status filters', body: 'Filter by Active, Draft or Archived to quickly find products by their publish state.' },
        { title: 'Bulk actions', body: 'Select multiple products with the checkbox to bulk-publish, archive or delete them.' },
        { title: 'Duplicate', body: 'Use the ⋯ menu on any product to duplicate it — useful for creating similar listings quickly.' },
        { title: 'Stock column', body: 'Red = out of stock, yellow = low stock. Click the product to adjust stock from the Inventory tab.' },
      ],
    },
  },
  {
    pattern: /^\/orders\/[^/]+/,
    tip: {
      heading: 'Order Detail',
      tips: [
        { title: 'Fulfilling an order', body: 'Start processing when preparation begins, then add tracking when the parcel ships.' },
        { title: 'Refunds', body: 'Open More actions and choose Issue refund. Review the amount and destination before confirming.' },
        { title: 'Order notes', body: 'Add internal notes visible only to admins — useful for special instructions or follow-ups.' },
        { title: 'Customer info', body: 'Click the customer name to open their full profile including order history.' },
      ],
    },
  },
  {
    pattern: /^\/orders/,
    tip: {
      heading: 'Orders',
      tips: [
        { title: 'Order statuses', body: 'Needs action = not started. In progress = being prepared or shipped. Completed = delivered.' },
        { title: 'Search & filter', body: 'Search by order number, customer name or email. Filter by status, date range or payment method.' },
        { title: 'Payment and fulfilment', body: 'Payment and fulfilment are separate: a paid order can still need processing or shipping.' },
        { title: 'Payment recovery', body: 'Abandoned carts with a started checkout appear in Payment Recoveries.' },
      ],
    },
  },
  {
    pattern: /^\/customers\/[^/]+/,
    tip: {
      heading: 'Customer Detail',
      tips: [
        { title: 'Order history', body: 'All orders placed by this customer are listed here with totals and status.' },
        { title: 'Lifetime value', body: 'Shows the total amount the customer has spent on your store.' },
        { title: 'Tags', body: 'Add tags to segment customers for marketing campaigns or filtering.' },
      ],
    },
  },
  {
    pattern: /^\/customers/,
    tip: {
      heading: 'Customers',
      tips: [
        { title: 'Guest vs registered', body: 'Guests checked out without an account. Registered customers have a saved profile and login.' },
        { title: 'Search', body: 'Search by name, email or phone number.' },
        { title: 'Export', body: 'Download the customer list as a CSV for email marketing tools.' },
        { title: 'Lifetime value', body: 'The LTV column shows total spending per customer — sort by it to find your best buyers.' },
      ],
    },
  },
  {
    pattern: /^\/inventory/,
    tip: {
      heading: 'Inventory',
      tips: [
        { title: 'Adjusting stock', body: 'Click a row to log a stock adjustment — increase for restocks, decrease for damage or loss.' },
        { title: 'History', body: 'Every stock change is logged with the reason, quantity and admin who made it.' },
        { title: 'Low stock filter', body: 'Use the "Low stock" filter to see only products nearing zero.' },
        { title: 'SKU search', body: 'Search by SKU to quickly find a specific variant.' },
      ],
    },
  },
  {
    pattern: /^\/collections\/[^/]+/,
    tip: {
      heading: 'Collection Editor',
      tips: [
        { title: 'Sections', body: 'A collection page is built from sections — each section is a row of content (hero, product grid, text).' },
        { title: 'Circles', body: 'Circles are small icon+label links shown in a row, often used for quick category navigation.' },
        { title: 'Publishing', body: 'Save as draft to preview. Publish to make the collection page live at its URL.' },
        { title: 'Adding products', body: 'Products are added to a collection from the product editor\'s Settings tab.' },
      ],
    },
  },
  {
    pattern: /^\/collections/,
    tip: {
      heading: 'Collections',
      tips: [
        { title: 'What is a collection?', body: 'A curated landing page grouping products by theme — e.g. "Wedding Guide" or "Top Gifts".' },
        { title: 'vs Categories', body: 'Categories organise navigation. Collections are editorial pages for marketing campaigns.' },
        { title: 'URL', body: 'Each collection lives at /collection/[slug] on your store.' },
      ],
    },
  },
  {
    pattern: /^\/categories/,
    tip: {
      heading: 'Categories',
      tips: [
        { title: 'Purpose', body: 'Categories power the shop navigation and product filtering. Every active product should be in a category.' },
        { title: 'Hierarchy', body: 'You can nest categories into sub-categories for better organisation.' },
        { title: 'Active / inactive', body: 'Inactive categories are hidden from the storefront but their products remain.' },
        { title: 'Slug', body: 'The category URL slug should be short and descriptive. Avoid changing it after publishing.' },
      ],
    },
  },
  {
    pattern: /^\/attributes/,
    tip: {
      heading: 'Attributes',
      tips: [
        { title: 'What are they?', body: 'Structured fields such as Shape, Pattern or Room. Buyers can filter the shop by them, unlike free-text specifications.' },
        { title: 'Categories', body: 'Leave categories empty to show an attribute for every product. Choose a category to limit it (sub-categories are included).' },
        { title: 'Limits', body: 'A single-choice attribute takes one value. Multi-choice attributes take up to the maximum you set.' },
        { title: 'Excel', body: 'Each attribute has a column attr_<key> in the product export and import, with labels separated by commas.' },
      ],
    },
  },
  {
    pattern: /^\/media/,
    tip: {
      heading: 'Media Library',
      tips: [
        { title: 'Upload', body: 'Drag and drop images or click Upload. Supported formats: JPG, PNG, WebP, SVG.' },
        { title: 'Alt text', body: 'Add alt text to every image for SEO and accessibility.' },
        { title: 'Reuse', body: 'Upload an image once and reuse it across multiple products and pages.' },
        { title: 'Size', body: 'Product images should be at least 800×800px. Keep files under 5MB for fast loading.' },
      ],
    },
  },
  {
    pattern: /^\/coupons/,
    tip: {
      heading: 'Coupons',
      tips: [
        { title: 'Discount types', body: 'Create percentage discounts (10% off), fixed amount (₹200 off) or free shipping coupons.' },
        { title: 'Usage limits', body: 'Set a maximum number of uses or a per-customer limit to prevent abuse.' },
        { title: 'Expiry date', body: 'Set a start and end date so coupons expire automatically.' },
        { title: 'Minimum order', body: 'Require a minimum cart value before the coupon applies.' },
      ],
    },
  },
  {
    pattern: /^\/reviews/,
    tip: {
      heading: 'Reviews',
      tips: [
        { title: 'Moderation', body: 'Approve reviews before they appear on the storefront, or set auto-approve in settings.' },
        { title: 'Responding', body: 'Reply to reviews publicly — responses appear below the review on the product page.' },
        { title: 'Rating filter', body: 'Filter by star rating to quickly find negative reviews that need attention.' },
      ],
    },
  },
  {
    pattern: /^\/returns\/[^/]+/,
    tip: {
      heading: 'Return Detail',
      tips: [
        { title: 'Processing', body: 'Review the return request, check the reason and approve or reject it.' },
        { title: 'Refund', body: 'After receiving and inspecting the item, review the amount and issue the refund from this return.' },
        { title: 'Status', body: 'Follow the progress bar from review through pickup, inspection and refund.' },
      ],
    },
  },
  {
    pattern: /^\/returns/,
    tip: {
      heading: 'Returns',
      tips: [
        { title: 'Return policy', body: 'Set your return window in the product editor\'s Pricing & Delivery tab, per product.' },
        { title: 'Filtering', body: 'Filter by status to see pending, approved or completed returns.' },
      ],
    },
  },
  {
    pattern: /^\/exchanges/,
    tip: {
      heading: 'Exchanges',
      tips: [
        { title: 'Exchange flow', body: 'Customer requests an exchange → you approve → new order is created with the replacement item.' },
        { title: 'Stock check', body: 'Make sure the replacement variant has sufficient stock before approving.' },
      ],
    },
  },
  {
    pattern: /^\/content\/homepage/,
    tip: {
      heading: 'Homepage',
      tips: [
        { title: 'Sections', body: 'Build the homepage by adding and reordering sections — hero banner, product grids, testimonials etc.' },
        { title: 'Preview', body: 'Use the Preview button to see how the homepage will look before publishing.' },
        { title: 'Publishing', body: 'Changes go live immediately when you click Publish.' },
      ],
    },
  },
  {
    pattern: /^\/content\/pages\/[^/]+/,
    tip: {
      heading: 'Page Editor',
      tips: [
        { title: 'Slug', body: 'The page URL slug should match the page content. Avoid changing it after the page is live.' },
        { title: 'SEO', body: 'Fill in the SEO title and description to improve search engine visibility.' },
        { title: 'Draft vs Published', body: 'Save as draft to review. Publish to make the page accessible on your store.' },
      ],
    },
  },
  {
    pattern: /^\/content\/pages/,
    tip: {
      heading: 'Pages',
      tips: [
        { title: 'Static pages', body: 'Use pages for content like About Us, Contact, FAQ, Privacy Policy and Terms.' },
        { title: 'Adding to navigation', body: 'After creating a page, add it to your navigation in the Navigation section.' },
      ],
    },
  },
  {
    pattern: /^\/nav-links/,
    tip: {
      heading: 'Navigation',
      tips: [
        { title: 'Header links', body: 'These are the links shown in your store\'s header navigation bar.' },
        { title: 'Order', body: 'Drag to reorder links. The order here is the order customers see them.' },
        { title: 'Active / inactive', body: 'Inactive links are hidden from the storefront without being deleted.' },
        { title: 'Linking products', body: 'You can link a nav item directly to a product from the product editor\'s Settings tab.' },
      ],
    },
  },
  {
    pattern: /^\/contacts/,
    tip: {
      heading: 'Contacts',
      tips: [
        { title: 'Source', body: 'Contacts come from customers who filled in your store\'s contact form.' },
        { title: 'Follow up', body: 'Mark contacts as resolved once you have replied or taken action.' },
        { title: 'Export', body: 'Download contacts as a CSV for your CRM or email tool.' },
      ],
    },
  },
  {
    pattern: /^\/notifications/,
    tip: {
      heading: 'Notifications',
      tips: [
        { title: 'Types', body: 'Notifications cover new orders, low stock alerts, new reviews and customer messages.' },
        { title: 'Mark as read', body: 'Click a notification to open the related page. It is marked as read automatically.' },
        { title: 'Badge', body: 'The red badge on the sidebar shows how many unread notifications you have.' },
      ],
    },
  },
  {
    pattern: /^\/settings\/store/,
    tip: {
      heading: 'Store Settings',
      tips: [
        { title: 'Store name & logo', body: 'Your store name and logo appear in the admin header and on the storefront.' },
        { title: 'Contact email', body: 'Used for order confirmation emails and customer replies.' },
        { title: 'Low stock threshold', body: 'Products with stock at or below this number show a low stock warning in the admin.' },
      ],
    },
  },
  {
    pattern: /^\/settings\/shipping/,
    tip: {
      heading: 'Shipping Settings',
      tips: [
        { title: 'Shipping zones', body: 'Define different rates for different countries or regions.' },
        { title: 'Free shipping threshold', body: 'Set a minimum order value above which shipping is free.' },
        { title: 'Flat rate vs calculated', body: 'Flat rate charges a fixed fee. Calculated rates use product weight and dimensions.' },
      ],
    },
  },
  {
    pattern: /^\/settings\/tax/,
    tip: {
      heading: 'Tax Settings',
      tips: [
        { title: 'Tax rates', body: 'Set tax rates per region. Rates are applied to the product price at checkout.' },
        { title: 'Inclusive vs exclusive', body: 'Inclusive tax is built into the displayed price. Exclusive tax is added at checkout.' },
      ],
    },
  },
  {
    pattern: /^\/settings\/currency/,
    tip: {
      heading: 'Currency Settings',
      tips: [
        { title: 'Base currency', body: 'All product prices are stored in the base currency (USD by default).' },
        { title: 'Additional currencies', body: 'Enable extra currencies to show localised prices to international customers.' },
        { title: 'Exchange rates', body: 'Rates are updated automatically. You can override them manually if needed.' },
      ],
    },
  },
  {
    pattern: /^\/settings\/localization/,
    tip: {
      heading: 'Localization',
      tips: [
        { title: 'Regions', body: 'Set up regions to control which currencies and languages are shown to customers in different countries.' },
        { title: 'Default region', body: 'The default region is shown to customers whose country is not matched by another region.' },
      ],
    },
  },
  {
    pattern: /^\/settings\/languages/,
    tip: {
      heading: 'Languages',
      tips: [
        { title: 'Adding languages', body: 'Enable additional languages so customers can browse your store in their preferred language.' },
        { title: 'Translations', body: 'After enabling a language, go to Translations to add translated content for products and pages.' },
      ],
    },
  },
  {
    pattern: /^\/translations/,
    tip: {
      heading: 'Translations',
      tips: [
        { title: 'What to translate', body: 'Product names, descriptions, page content and navigation labels can all be translated.' },
        { title: 'Fallback', body: 'If a translation is missing, the default language (English) is shown instead.' },
        { title: 'Adding languages', body: 'Enable languages first in Settings → Languages before translating here.' },
      ],
    },
  },
];

function getTip(pathname: string): PageTip | null {
  const match = TIPS.find(({ pattern }) => pattern.test(pathname));
  return match?.tip ?? null;
}

export function PageTips() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const tip = getTip(pathname);

  if (!tip) return null;

  return (
    <>
      {/* Floating help button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Page tips"
        className={cn(
          'fixed bottom-6 right-6 z-50 flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition-colors',
          'bg-brand-600 text-white hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
        )}
      >
        <HelpCircle className="h-5 w-5" aria-hidden />
      </button>

      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/20 backdrop-blur-sm"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      {/* Tips panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Tips: ${tip.heading}`}
        className={cn(
          'fixed bottom-0 right-0 top-0 z-50 flex w-80 flex-col bg-white shadow-2xl transition-transform duration-300',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sand-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-brand-600" aria-hidden />
            <span className="font-semibold text-ink">{tip.heading} — Tips</span>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close tips"
            className="rounded p-1 text-ink-muted hover:bg-sand-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {/* Tips list */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <ul className="space-y-5">
            {tip.tips.map((t) => (
              <li key={t.title}>
                <p className="mb-1 text-sm font-medium text-ink">{t.title}</p>
                <p className="text-sm leading-relaxed text-ink-muted">{t.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
