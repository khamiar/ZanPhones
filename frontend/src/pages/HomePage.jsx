import { Link } from "react-router-dom";
import { ArrowRight, ShieldCheck, Truck, Headphones } from "lucide-react";
import ProductList from "../components/ProductList";
export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="hero-kicker">THE SMARTER WAY TO SHOP</span>
          <h1>
            Tech that keeps
            <br />
            <em>you moving.</em>
          </h1>
          <p>
            Discover phones and everyday essentials picked for the way you live.
          </p>
          <Link to="/products" className="button button-light">
            Explore the collection <ArrowRight size={17} />
          </Link>
        </div>
        <div className="hero-orbit">
          <div className="orbit-ring" />
          <div className="hero-phone">
            <span>Z</span>
            <small>01</small>
          </div>
          <div className="hero-dot dot-one" />
          <div className="hero-dot dot-two" />
        </div>
        <div className="hero-index">
          01 <span>—</span> 03
        </div>
      </section>
      <div className="benefits">
        <div>
          <Truck />
          <span>
            <b>Convenient delivery</b>
            <small>Across Zanzibar</small>
          </span>
        </div>
        <div>
          <ShieldCheck />
          <span>
            <b>Shop with confidence</b>
            <small>Quality you can trust</small>
          </span>
        </div>
        <div>
          <Headphones />
          <span>
            <b>Here to help</b>
            <small>Friendly local support</small>
          </span>
        </div>
      </div>
      <section className="catalog-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CURATED FOR YOU</span>
            <h2>Meet your next upgrade.</h2>
          </div>
          <Link to="/products" className="text-link">
            View all products <ArrowRight size={16} />
          </Link>
        </div>
        <ProductList />
      </section>
    </>
  );
}
