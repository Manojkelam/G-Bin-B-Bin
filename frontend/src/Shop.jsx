
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./lib/supabaseClient";
import "./Shop.css";

const products = [
  {
    id: "g_bin",
    name: "G-Bin",
    category: "BIODEGRADABLE WASTE",
    description: "For suitable organic household waste.",
    color: "green",
    symbol: "G",
    price: 50,
  },
  {
    id: "b_bin",
    name: "B-Bin",
    category: "DRY RECYCLABLES",
    description: "For clean, accepted recyclable materials.",
    color: "blue",
    symbol: "B",
    price: 50,
  },
  {
    id: "combo",
    name: "G-Bin + B-Bin Combo",
    category: "COMPLETE HOUSEHOLD SET",
    description: "Both bins for household waste segregation.",
    color: "combo",
    symbol: "GB",
    price: 97,
  },
];

const orderStatuses = {
  pending: "Awaiting confirmation",
  confirmed: "Order confirmed",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

function money(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(Number(paise) / 100);
}

async function getHousehold() {
  const { data, error } = await supabase.auth.getUser();

  if (error) throw error;

  if (!data.user) {
    throw new Error("Please log in again.");
  }

  const result = await supabase
    .from("households")
    .select("id")
    .eq("owner_id", data.user.id)
    .maybeSingle();

  if (result.error) throw result.error;

  if (!result.data) {
    throw new Error("Household record not found.");
  }

  return result.data;
}

function Shop() {
  const [form, setForm] = useState({
    product_type: "combo",
    quantity: "1",
    delivery_address: "",
    customer_notes: "",
  });

  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [checkout, setCheckout] = useState(null);
  const [paying, setPaying] = useState(false);

  const selectedProduct = products.find(
    (product) => product.id === form.product_type
  );

  const quantity = Number(form.quantity);

  const validQuantity =
    Number.isInteger(quantity) &&
    quantity >= 1 &&
    quantity <= 50;

  const total = validQuantity
    ? selectedProduct.price * quantity
    : 0;

  // ================= LOAD ORDERS =================

  const loadOrders = useCallback(async () => {
    setLoadingOrders(true);
    setLoadError("");

    try {
      const household = await getHousehold();

      const { data, error } = await supabase
        .from("orders")
        .select(
          "id, product_type, quantity, status, payment_status, delivery_address, created_at, unit_price_paise, total_amount_paise"
        )
        .eq("household_id", household.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const records = data || [];
      let paymentRecords = [];

      if (records.length > 0) {
        const result = await supabase
          .from("demo_payments")
          .select(
            "id, order_id, amount_paise, status, created_at"
          )
          .in(
            "order_id",
            records.map((order) => order.id)
          )
          .order("created_at", { ascending: false });

        if (result.error) throw result.error;

        paymentRecords = result.data || [];
      }

      setOrders(records);
      setPayments(paymentRecords);
    } catch (error) {
      setLoadError(
        error.message || "Could not load your orders."
      );
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  // ================= INITIALISE SHOP =================

  useEffect(() => {
    let active = true;

    const initialiseShop = async () => {
      try {
        const { data, error } =
          await supabase.auth.getUser();

        if (error) throw error;

        if (!data.user) {
          throw new Error("Please log in to access the shop.");
        }

        const { data: profile, error: profileError } =
          await supabase
            .from("profiles")
            .select("address")
            .eq("id", data.user.id)
            .maybeSingle();

        if (profileError) throw profileError;

        if (active && profile?.address) {
          setForm((previous) => ({
            ...previous,
            delivery_address:
              previous.delivery_address || profile.address,
          }));
        }

        if (active) await loadOrders();
      } catch (error) {
        if (active) {
          setLoadError(error.message);
          setLoadingOrders(false);
        }
      }
    };

    initialiseShop();

    return () => {
      active = false;
    };
  }, [loadOrders]);

  // ================= PRODUCT SELECTION =================

  const chooseProduct = (productId) => {
    setForm((previous) => ({
      ...previous,
      product_type: productId,
    }));

    document
      .getElementById("shop-order-form")
      ?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
  };

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // ================= PLACE ORDER =================

  const handlePlaceOrder = async (event) => {
    event.preventDefault();

    if (submitting) return;

    const address = form.delivery_address.trim();

    if (!validQuantity) {
      alert("Please enter a quantity between 1 and 50.");
      return;
    }

    if (!address) {
      alert("Please enter the delivery address.");
      return;
    }

    setSubmitting(true);
    setLoadError("");
    setMessage("");

    try {
      const household = await getHousehold();

      const { error } = await supabase
        .from("orders")
        .insert({
          household_id: household.id,
          product_type: form.product_type,
          quantity,
          delivery_address: address,
          customer_notes:
            form.customer_notes.trim() || null,
        });

      if (error) throw error;

      setMessage(
        "Order placed successfully! Awaiting admin confirmation."
      );

      setForm((previous) => ({
        ...previous,
        quantity: "1",
        customer_notes: "",
      }));

      await loadOrders();

      alert(
        "Order placed successfully. Complete demo payment after admin confirmation."
      );
    } catch (error) {
      setLoadError(error.message);
      alert("Could not submit order: " + error.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ================= DEMO PAYMENT =================

  const handleDemoPayment = async (success) => {
    if (!checkout || paying) return;

    setPaying(true);
    setLoadError("");
    setMessage("");

    try {
      const { error } = await supabase.rpc(
        "process_demo_payment",
        {
          p_order_id: checkout.id,
          p_success: success,
        }
      );

      if (error) throw error;

      setCheckout(null);

      const resultMessage = success
        ? "Demo payment successful! No real money deducted."
        : "Demo payment failed. Please retry.";

      setMessage(resultMessage);

      await loadOrders();

      alert(resultMessage);
    } catch (error) {
      setLoadError(error.message);
      alert("Demo payment error: " + error.message);
    } finally {
      setPaying(false);
    }
  };

  const getProductName = (productType) => {
    return (
      products.find(
        (product) => product.id === productType
      )?.name || productType
    );
  };

  // ================= SHOP UI =================

  return (
    <div className="shop-page">

      {/* HERO SECTION */}

      <section className="shop-hero">
        <div className="shop-hero-copy">
          <span className="shop-eyebrow">
            THE G-BIN &amp; B-BIN SHOP
          </span>

          <h2>Small Bins. Bigger Impact.</h2>

          <p>
            Choose the bins that help your household
            separate organic waste from dry recyclable
            materials.
          </p>

          <span className="shop-info-pill">
            🌱 A cleaner home starts here
          </span>

          <span className="shop-info-pill">
            Demo Payments Enabled
          </span>
        </div>

        <div
          className="shop-hero-art"
          aria-hidden="true"
        >
          <div className="shop-hero-bin green-hero-bin">
            G
          </div>

          <div className="shop-hero-bin blue-hero-bin">
            B
          </div>
        </div>
      </section>

      {loadError && (
        <div className="shop-error-message" role="alert">
          <strong>Something went wrong</strong>
          <p>{loadError}</p>
        </div>
      )}

      {message && (
        <div className="shop-success-message" role="status">
          {message}
        </div>
      )}

      {/* PRODUCT CARDS */}

      <div className="shop-section-heading">
        <div>
          <h2>Choose Your Bins</h2>
          <p>
            Affordable bins for responsible waste segregation.
          </p>
        </div>
      </div>

      <section className="shop-products-grid">
        {products.map((product) => (
          <article
            className="shop-product-card"
            key={product.id}
          >
            <div
              className={`shop-product-visual ${product.color}`}
            >
              {product.id === "combo" ? (
                <div className="shop-combo-symbols">
                  <div className="shop-bin-drawing">
                    <div className="shop-bin-lid" />
                    <div className="shop-bin-body">
                      G
                    </div>
                  </div>

                  <div className="shop-bin-drawing blue-bin">
                    <div className="shop-bin-lid" />
                    <div className="shop-bin-body">
                      B
                    </div>
                  </div>
                </div>
              ) : (
                <div className="shop-bin-drawing">
                  <div className="shop-bin-lid" />

                  <div className="shop-bin-body">
                    {product.symbol}
                  </div>
                </div>
              )}
            </div>

            <span className="shop-product-category">
              {product.category}
            </span>

            <h3>{product.name}</h3>

            <p>{product.description}</p>

            <div className="shop-price-row">
              <strong>₹{product.price}</strong>

              {product.id === "combo" && (
                <>
                  <del>₹100</del>
                  <span>Save ₹3</span>
                </>
              )}
            </div>

            <button
              type="button"
              className={
                form.product_type === product.id
                  ? "shop-select-btn selected"
                  : "shop-select-btn"
              }
              onClick={() => chooseProduct(product.id)}
            >
              {form.product_type === product.id
                ? "Selected ✓"
                : "Select product →"}
            </button>
          </article>
        ))}
      </section>

      {/* ORDER FORM */}

      <section
        className="shop-order-panel"
        id="shop-order-form"
      >
        <div className="shop-section-heading">
          <div>
            <span className="shop-eyebrow">
              ORDER DETAILS
            </span>

            <h2>Place Your Order</h2>

            <p>
              Submit your request for administrator
              confirmation.
            </p>
          </div>
        </div>

        <form
          className="shop-order-form"
          onSubmit={handlePlaceOrder}
        >
          <div className="shop-form-field">
            <label htmlFor="shop-product">
              Selected product
            </label>

            <select
              id="shop-product"
              name="product_type"
              value={form.product_type}
              onChange={handleChange}
              required
            >
              {products.map((product) => (
                <option
                  key={product.id}
                  value={product.id}
                >
                  {product.name} — ₹{product.price}
                </option>
              ))}
            </select>
          </div>

          <div className="shop-form-field">
            <label htmlFor="shop-quantity">
              Quantity
            </label>

            <input
              id="shop-quantity"
              name="quantity"
              type="number"
              min="1"
              max="50"
              value={form.quantity}
              onChange={handleChange}
              required
            />
          </div>

          <div className="shop-form-field shop-wide-field">
            <label htmlFor="shop-address">
              Delivery address
            </label>

            <textarea
              id="shop-address"
              name="delivery_address"
              rows="3"
              value={form.delivery_address}
              onChange={handleChange}
              placeholder="Confirm your delivery address"
              required
            />
          </div>

          <div className="shop-form-field shop-wide-field">
            <label htmlFor="shop-notes">
              Additional notes (optional)
            </label>

            <textarea
              id="shop-notes"
              name="customer_notes"
              rows="2"
              value={form.customer_notes}
              onChange={handleChange}
              placeholder="Add delivery instructions"
            />
          </div>

          {/* PRICE CALCULATION */}

          <div className="shop-price-summary shop-wide-field">
            <span>Unit Price</span>

            <strong>₹{selectedProduct.price}</strong>

            <span>Quantity</span>

            <strong>
              {validQuantity ? quantity : 0}
            </strong>

            <span>Delivery Charge</span>

            <strong>₹0</strong>

            <span className="shop-total-label">
              Total Amount
            </span>

            <strong className="shop-total-value">
              ₹{total}
            </strong>
          </div>

          <div className="shop-order-notice shop-wide-field">
            <strong>
              Order confirmation and payment
            </strong>

            <p>
              Your order must be confirmed by the
              administrator. After confirmation, complete
              your demo payment from My Orders.
              No real money will be deducted.
            </p>
          </div>

          <button
            type="submit"
            className="shop-submit-btn shop-wide-field"
            disabled={
              submitting ||
              loadingOrders ||
              !validQuantity
            }
          >
            {submitting
              ? "Submitting order..."
              : `Place Order — ₹${total}`}
          </button>
        </form>
      </section>

      {/* ORDER HISTORY */}

      <section className="shop-orders-section">
        <div className="shop-section-heading">
          <div>
            <h2>My Orders</h2>

            <p>
              Track your orders and demo payment status.
            </p>
          </div>

          <button
            type="button"
            className="shop-refresh-btn"
            onClick={loadOrders}
            disabled={loadingOrders}
          >
            {loadingOrders
              ? "Loading..."
              : "↻ Refresh"}
          </button>
        </div>

        {loadingOrders ? (
          <div className="shop-empty-state">
            Loading your orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="shop-empty-state">
            <span>🛍️</span>

            <h3>No orders yet</h3>

            <p>
              Your order requests will appear here.
            </p>
          </div>
        ) : (
          <div className="shop-orders-list">
            {orders.map((order) => {
              const successfulPayment = payments.find(
                (payment) =>
                  payment.order_id === order.id &&
                  payment.status === "success"
              );

              const latestPayment = payments.find(
                (payment) =>
                  payment.order_id === order.id
              );

              const demoStatus = successfulPayment
                ? "success"
                : latestPayment?.status || "pending";

              const canPay =
                order.status === "confirmed" &&
                ["pending", "failed"].includes(
                  order.payment_status
                ) &&
                !successfulPayment;

              return (
                <article
                  className="shop-order-card"
                  key={order.id}
                >
                  <div className="shop-order-symbol">
                    📦
                  </div>

                  <div className="shop-order-info">
                    <strong>
                      {getProductName(order.product_type)}
                    </strong>

                    <span>
                      Order #
                      {order.id.slice(0, 8).toUpperCase()}
                    </span>

                    <span>
                      Quantity: {order.quantity}
                    </span>

                    <span>
                      Amount:{" "}
                      {money(order.total_amount_paise)}
                    </span>

                    <span>
                      {order.delivery_address}
                    </span>

                    <span>
                      {new Date(
                        order.created_at
                      ).toLocaleDateString("en-IN")}
                    </span>

                    {successfulPayment && (
                      <span>
                        Demo transaction:{" "}
                        {successfulPayment.id
                          .slice(0, 8)
                          .toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="shop-order-statuses">
                    <span
                      className={`shop-status-pill ${order.status}`}
                    >
                      {orderStatuses[order.status] ||
                        order.status}
                    </span>

                    <span
                      className={`shop-demo-status ${demoStatus}`}
                    >
                      Demo: {demoStatus}
                    </span>

                    <span className="shop-payment-status">
                      Real payment: {order.payment_status}
                    </span>

                    {canPay && (
                      <button
                        type="button"
                        className="shop-pay-btn"
                        onClick={() => setCheckout(order)}
                      >
                        {demoStatus === "failed"
                          ? "Retry Demo Payment"
                          : "Pay Now (Demo)"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* PAYMENT CHECKOUT */}

      {checkout && (
        <div className="shop-checkout-overlay">
          <section
            className="shop-checkout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
          >
            <div className="shop-checkout-header">
              <span>GB PAYMENT</span>

              <button
                type="button"
                aria-label="Close checkout"
                disabled={paying}
                onClick={() => setCheckout(null)}
              >
                ×
              </button>
            </div>

            <h2 id="checkout-title">
              Demo Payment Checkout
            </h2>

            <p>
              No real money will be deducted.
            </p>

            <div className="shop-checkout-amount">
              <span>Total Amount</span>

              <strong>
                {money(checkout.total_amount_paise)}
              </strong>
            </div>

            <div className="shop-demo-warning">
              🛡️ TEST MODE — Academic project
              demonstration. Do not enter real
              banking or card details.
            </div>

            <button
              type="button"
              className="shop-pay-btn shop-success-btn"
              disabled={paying}
              onClick={() => handleDemoPayment(true)}
            >
              {paying
                ? "Processing..."
                : "Simulate Successful Payment"}
            </button>

            <button
              type="button"
              className="shop-failure-btn"
              disabled={paying}
              onClick={() => handleDemoPayment(false)}
            >
              Simulate Failed Payment
            </button>

            <small>
              G-Bin &amp; B-Bin · Academic Project Demo
            </small>
          </section>
        </div>
      )}
    </div>
  );
}

export default Shop;
