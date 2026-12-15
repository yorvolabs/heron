import type { Recipe } from './types.js';

// Shared Shopware selectors and scenarios used as the base for all SW versions.
// Version-specific files override only what differs.
export const shopwareBaseRecipe: Recipe = {
  platform: 'shopware',
  name: 'Shopware',
  // Checked against the stock Shopware 6.6.10.6 storefront.
  selectors: {
    category_link: 'a.main-navigation-link',
    product_listing_item: '.product-box .product-name',
    add_to_cart: '#productDetailPageBuyProductForm .btn-buy',
    cart_icon: '.header-cart-btn',
    cart_quantity: '.header-cart-badge',
    checkout_begin: '.begin-checkout-btn',
    address_salutation: '#personalSalutation',
    address_firstname: '#personalFirstName',
    address_lastname: '#personalLastName',
    address_email: '#personalMail',
    address_street: '#billingAddressAddressStreet',
    address_city: '#billingAddressAddressCity',
    address_zipcode: '#billingAddressAddressZipcode',
    address_country: '#billingAddressAddressCountry',
    address_submit: '.register-submit button[type="submit"]',
    shipping_method: '.shipping-method-input',
    payment_method: '.payment-method-input',
    terms: '#tos',
    place_order: '#confirmFormSubmit',
    order_confirmation: '.finish-header',
    order_number: '.finish-ordernumber',
    order_summary: '.finish-order-details',
    cookie_accept: '.js-cookie-permission-button button',
  },
  scenarios: {
    guest_checkout: {
      name: 'Guest Checkout',
      tags: ['smoke', 'revenue-critical'],
      steps: [
        { type: 'navigate', retryable: true },
        { type: 'clickProduct', retryable: true },
        { type: 'addToCart' },
        { type: 'openCart', retryable: true },
        { type: 'beginCheckout' },
        { type: 'fillAddress' },
        { type: 'selectShipping' },
        { type: 'selectPayment' },
        { type: 'placeOrder' },
        { type: 'assertOrderConfirmation' },
      ],
    },
  },
};
