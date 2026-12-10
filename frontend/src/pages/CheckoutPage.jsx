import { useEffect, useState, useContext } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  LockKeyhole,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import api from "../services/api";
import { CartContext } from "../context/CartContext";
import { PageSkeleton } from "../components/PageSkeleton";
import { useMinimumLoading } from "../components/useMinimumLoading";

const money = (amount, currency = "TZS") => {
  return `${currency} ${Number(amount).toLocaleString("en-US", {
    minimumFractionDigits: currency === "USD" ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
};

function CheckoutPage() {
  const [branches, setBranches] = useState([]);
  const [loadingBranches, startLoading, finishLoading] = useMinimumLoading(
    false,
    400,
  );
  const [error, setError] = useState("");
  const { cart, clearCart } = useContext(CartContext);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [order, setOrder] = useState(null);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    branch_id: "",
    currency: "TZS",
  });
  const subtotal = cart.reduce((sum, item) => {
    const price =
      formData.currency === "USD"
        ? Number(item.price_usd)
        : Number(item.price_tzs);

    return sum + price * item.quantity;
  }, 0);

  useEffect(() => {
    async function fetchBranches() {
      startLoading();
      try {
        const response = await api.get("branches/", {
          skipAuth: true,
          skipAuthRefresh: true,
        });
        setBranches(response.data);
      } catch (err) {
        console.error(err);
        setError("Unable to load branches. Please refresh and try again.");
      } finally {
        finishLoading();
      }
    }
    fetchBranches();
  }, [startLoading, finishLoading]);

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((previous) => ({ ...previous, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!cart.length) {
      setError("Your shopping cart is empty.");
      return;
    }
    setError("");
    setIsSubmitting(true);
    const orderData = {
      customer: { name: formData.name, phone: formData.phone },
      branch_id: Number(formData.branch_id),
      currency: formData.currency,
      items: cart.map((item) => ({
        product_id: item.id,
        quantity: item.quantity,
      })),
    };
    try {
      const response = await api.post("orders/create/", orderData, {
        skipAuth: true,
        skipAuthRefresh: true,
      });
      setOrder(response.data);
      clearCart();
    } catch (err) {
      console.error("Checkout error:", err);
      setError(
        err.response?.data?.detail ||
          "Unable to place your order. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (loadingBranches) return <PageSkeleton type="checkout" />;
  return (
    <section className="checkout-page">
      <Link to="/cart" className="checkout-back">
        <ArrowLeft size={16} /> Back to your bag
      </Link>
      <div className="checkout-heading">
        <span className="eyebrow">ALMOST YOURS</span>
        <h1>Checkout</h1>
        <p>Share your details and choose a convenient branch.</p>
      </div>
      {order ? (
        <div className="order-success">
          <span className="success-icon">
            <CheckCircle2 size={30} />
          </span>
          <span className="eyebrow">ORDER CONFIRMED</span>
          <h2>Thank you for your order.</h2>
          <p>
            Your order number is <strong>{order.order_number}</strong>
          </p>
          <div className="success-total">
            {order.currency} {Number(order.total_amount).toLocaleString()}
          </div>
          <span className="order-status">Status: {order.status}</span>
          <a
            href={order.whatsapp_link}
            target="_blank"
            rel="noopener noreferrer"
            className="checkout-submit success-whatsapp"
          >
            Confirm on WhatsApp
          </a>
          <Link to="/products" className="checkout-back success-return">
            Continue shopping
          </Link>
        </div>
      ) : (
        <div className="checkout-layout">
          <form className="checkout-form" onSubmit={handleSubmit}>
            <div className="checkout-section-title">
              <span>01</span>
              <div>
                <h2>Contact information</h2>
                <p>We’ll use these details for your order.</p>
              </div>
            </div>
            {error && (
              <div className="checkout-error" role="alert">
                {error}
              </div>
            )}
            <div className="checkout-field">
              <label htmlFor="customer-name">Full name</label>
              <input
                id="customer-name"
                type="text"
                name="name"
                autoComplete="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g. Amina Hassan"
                required
              />
            </div>
            <div className="checkout-field">
              <label htmlFor="customer-phone">Phone number</label>
              <input
                id="customer-phone"
                type="tel"
                name="phone"
                autoComplete="tel"
                value={formData.phone}
                onChange={handleChange}
                placeholder="e.g. 0712 345 678"
                required
              />
              <small>We may contact you about your delivery.</small>
            </div>
            <div className="checkout-section-title branch-title">
              <span>02</span>
              <div>
                <h2>Delivery details</h2>
                <p>Select the branch that works best for you.</p>
              </div>
            </div>
            <div className="checkout-field">
              <label htmlFor="branch-id">Select branch</label>
              <select
                id="branch-id"
                name="branch_id"
                value={formData.branch_id}
                onChange={handleChange}
                required
              >
                <option value="">Choose a branch</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} — {branch.city}
                  </option>
                ))}
              </select>
            </div>
            <div className="checkout-field">
              <label htmlFor="currency">Payment currency</label>
              <select
                id="currency"
                name="currency"
                value={formData.currency}
                onChange={handleChange}
              >
                <option value="TZS">Tanzanian Shilling (TZS)</option>
                <option value="USD">US Dollar (USD)</option>
              </select>
            </div>
            <button
              type="submit"
              className="checkout-submit"
              disabled={isSubmitting || cart.length === 0}
            >
              {isSubmitting ? (
                <>
                  <span className="checkout-spinner" /> Placing your order…
                </>
              ) : (
                <>
                  Place order securely <LockKeyhole size={16} />
                </>
              )}
            </button>
            <div className="checkout-security">
              <ShieldCheck size={15} /> Your details are handled securely.
            </div>
          </form>
          <aside className="checkout-order-panel">
            <div className="checkout-order-heading">
              <div>
                <span className="eyebrow">YOUR BAG</span>
                <h2>Order summary</h2>
              </div>
              <span className="checkout-item-count">
                {cart.reduce((sum, item) => sum + item.quantity, 0)}
              </span>
            </div>
            {!cart.length ? (
              <div className="checkout-empty">
                <ShoppingBag size={20} />
                <p>Your bag is empty.</p>
                <Link to="/products">Browse products</Link>
              </div>
            ) : (
              <div className="checkout-order-items">
                {cart.map((item) => {
                  const image =
                    item.images?.find((entry) => entry.is_primary)?.image ||
                    item.images?.[0]?.image;
                  return (
                    <div className="checkout-order-item" key={item.id}>
                      <div className="checkout-order-image">
                        {image ? (
                          <img src={image} alt="" />
                        ) : (
                          <ShoppingBag size={18} />
                        )}
                        <span>{item.quantity}</span>
                      </div>
                      <div className="checkout-order-product">
                        <strong>{item.name}</strong>
                        <small>
                          {money(
                            formData.currency === "USD"
                              ? item.price_usd
                              : item.price_tzs,
                            formData.currency,
                          )}{" "}
                          each
                        </small>
                      </div>
                      <b>{money(
                        formData.currency === "USD"
                          ? item.price_usd
                          : item.price_tzs,
                        formData.currency
                      )} × {item.quantity}</b>
                      {/* <b>{money(Number(item.price_tzs) * item.quantity)}</b> */}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="checkout-subtotal">
              <span>Subtotal</span>
              <strong>{money(subtotal, formData.currency)}</strong>
            </div>
            <p className="checkout-note">
              Final total and delivery arrangements are confirmed with your
              selected branch.
            </p>
            <div className="checkout-trust">
              <ShieldCheck size={16} />
              <span>Thoughtful tech, friendly local support.</span>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
export default CheckoutPage;
