import { useContext, useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, Truck } from "lucide-react";
import { CartContext } from "../context/CartContext";
import { PageSkeleton } from "../components/PageSkeleton";
import { useMinimumLoading } from "../components/useMinimumLoading";

const money = (amount) => `TZS ${Number(amount).toLocaleString()}`;

export default function CartPage() {
  const { cart, updateQuantity, removeFromCart } = useContext(CartContext);
  const [loading, startLoading, finishLoading] = useMinimumLoading(false, 3000);
  useEffect(() => { startLoading(); finishLoading(); }, [startLoading, finishLoading]);
  const total = cart.reduce((sum, item) => sum + Number(item.price_tzs) * item.quantity, 0);

  if (loading) return <PageSkeleton type="cart" />;

  return <section className="cart-page">
    <div className="cart-heading"><div><span className="eyebrow">YOUR SELECTION</span><h1>Your shopping bag</h1><p>{cart.length ? `${cart.reduce((count, item) => count + item.quantity, 0)} items ready when you are` : "A few good things are waiting to be picked."}</p></div><Link to="/products" className="cart-back-link"><ArrowLeft size={16}/> Continue shopping</Link></div>

    {!cart.length ? <div className="cart-empty"><div className="cart-empty-icon"><ShoppingBag size={27}/></div><h2>Your bag is taking a breather</h2><p>Explore our collection and add something you love.</p><Link to="/products" className="cart-primary-button">Browse products <ArrowRight size={16}/></Link></div> :
      <div className="cart-layout">
        <div className="cart-items-panel"><div className="cart-items-label">ITEMS <span>{cart.length}</span></div>
          {cart.map((item) => {
            const image = item.images?.find((entry) => entry.is_primary)?.image || item.images?.[0]?.image;
            return <article className="cart-item" key={item.id}>
              <Link to={`/products/${item.id}`} className="cart-item-image">{image ? <img src={image} alt={item.name}/> : <ShoppingBag size={25}/>}</Link>
              <div className="cart-item-details"><span className="cart-item-category">{item.category_name || "ZAN PHONES"}</span><Link to={`/products/${item.id}`} className="cart-item-name">{item.name}</Link><span className="cart-item-unit">{money(item.price_tzs)} each</span>
                <div className="cart-mobile-controls"><div className="quantity-control"><button aria-label={`Decrease ${item.name} quantity`} onClick={()=>updateQuantity(item.id,item.quantity-1)} disabled={item.quantity<=1}><Minus size={14}/></button><span aria-live="polite">{item.quantity}</span><button aria-label={`Increase ${item.name} quantity`} onClick={()=>updateQuantity(item.id,item.quantity+1)}><Plus size={14}/></button></div><button className="cart-remove" onClick={()=>removeFromCart(item.id)} aria-label={`Remove ${item.name}`}><Trash2 size={15}/><span>Remove</span></button></div>
              </div>
              <div className="cart-item-end"><strong>{money(Number(item.price_tzs)*item.quantity)}</strong><div className="quantity-control"><button aria-label={`Decrease ${item.name} quantity`} onClick={()=>updateQuantity(item.id,item.quantity-1)} disabled={item.quantity<=1}><Minus size={14}/></button><span aria-live="polite">{item.quantity}</span><button aria-label={`Increase ${item.name} quantity`} onClick={()=>updateQuantity(item.id,item.quantity+1)}><Plus size={14}/></button></div><button className="cart-remove" onClick={()=>removeFromCart(item.id)} aria-label={`Remove ${item.name}`}><Trash2 size={15}/><span>Remove</span></button></div>
            </article>;
          })}
          <Link to="/products" className="cart-back-link cart-bottom-link"><ArrowLeft size={15}/> Add more products</Link>
        </div>
        <aside className="cart-summary-panel"><span className="eyebrow">ORDER SUMMARY</span><h2>Summary</h2><div className="summary-line"><span>Subtotal</span><strong>{money(total)}</strong></div><div className="summary-line"><span>Delivery</span><span className="summary-muted">Calculated at checkout</span></div><div className="summary-total"><span>Total</span><strong>{money(total)}</strong></div><p className="summary-tax-note">Final delivery details are confirmed with your branch.</p><Link to="/checkout" className="cart-primary-button checkout-button">Continue to checkout <ArrowRight size={16}/></Link><div className="summary-promise"><Truck size={17}/><span>Convenient delivery across Zanzibar</span></div><div className="summary-promise"><ShieldCheck size={17}/><span>Secure, friendly local service</span></div></aside>
      </div>}
  </section>;
}
