import { useEffect, useState, useContext } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Minus, Plus, ShieldCheck, ShoppingBag, Truck } from "lucide-react";
import { CartContext } from "../context/CartContext";
import api from "../services/api";
import { PageSkeleton } from "../components/PageSkeleton";
import { useMinimumLoading } from "../components/useMinimumLoading";

function ProductDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [loading, startLoading, finishLoading] = useMinimumLoading(false, 400);
  const [error, setError] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [selectedImage, setSelectedImage] = useState(0);
  const [added, setAdded] = useState(false);
  const { addToCart } = useContext(CartContext);

  useEffect(() => {
    startLoading();
    async function fetchProduct() {
      try {
        const response = await api.get(`products/${id}/`, {
          skipAuth: true,
          skipAuthRefresh: true,
        });
        setProduct(response.data);
        setSelectedImage(0);
      } catch (err) {
        console.error(err);
        setError("We couldn't load this product. Please try again.");
      } finally {
        finishLoading();
      }
    }
    fetchProduct();
  }, [id, startLoading, finishLoading]);

  if (loading) return <PageSkeleton type="detail" />;
  if (error) return <div className="detail-state"><h2>Product unavailable</h2><p>{error}</p><button className="detail-secondary-button" onClick={()=>navigate(-1)}><ArrowLeft size={16}/> Go back</button></div>;
  if (!product) return <div className="detail-state"><h2>Product not found</h2><Link to="/products" className="detail-secondary-button">Browse products <ArrowRight size={16}/></Link></div>;

  const images = product.images || [];
  const primaryImage = images.find((image) => image.is_primary) || images[selectedImage] || images[0];
  const price = Number(product.price_tzs).toLocaleString();

  function handleAddToCart() {
    for (let index = 0; index < quantity; index += 1) addToCart(product);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1800);
  }

  return <section className="detail-page">
    <button className="detail-back" onClick={() => navigate(-1)}><ArrowLeft size={16}/> Back to browsing</button>
    <div className="detail-layout">
      <div className="detail-gallery"><div className="detail-main-image">{primaryImage?.image ? <img src={primaryImage.image} alt={product.name}/> : <div className="detail-image-placeholder"><ShoppingBag size={42}/></div>}</div>
        {images.length > 1 && <div className="detail-thumbnails">{images.map((image,index)=><button type="button" key={image.id || image.image} className={`detail-thumbnail ${selectedImage===index?"selected":""}`} onClick={()=>setSelectedImage(index)} aria-label={`View product image ${index+1}`}><img src={image.image} alt=""/></button>)}</div>}
      </div>
      <div className="detail-info"><span className="eyebrow">{product.category_name || "ZAN PHONES COLLECTION"}</span><h1>{product.name}</h1><div className="detail-rating"><span aria-hidden="true">★★★★★</span><small>Carefully selected by Zan Phones</small></div><div className="detail-price">TZS {price}</div><p className="detail-description">{product.description || "A thoughtful pick for your everyday. Contact our team if you need more product information."}</p><div className="detail-divider"/><div className="detail-availability"><span className="availability-dot"/> Available to order</div>
        <div className="detail-buy-row"><div className="quantity-control detail-quantity"><button aria-label="Decrease quantity" disabled={quantity<=1} onClick={()=>setQuantity(value=>Math.max(1,value-1))}><Minus size={14}/></button><span aria-live="polite">{quantity}</span><button aria-label="Increase quantity" onClick={()=>setQuantity(value=>value+1)}><Plus size={14}/></button></div><button className={`detail-add-button ${added?"added":""}`} onClick={handleAddToCart}>{added?<Check size={17}/>:<ShoppingBag size={17}/>} {added?"Added to your bag":"Add to bag"}</button></div>
        <div className="detail-promises"><div><Truck size={18}/><span><b>Convenient delivery</b><small>Across Zanzibar</small></span></div><div><ShieldCheck size={18}/><span><b>Shop with confidence</b><small>Local support when you need it</small></span></div></div>
      </div>
    </div>
  </section>;
}
export default ProductDetailsPage;
