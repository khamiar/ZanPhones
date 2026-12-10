import { useEffect, useState, useContext, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ShoppingBag, RotateCw, Search, X } from "lucide-react";

import { CartContext } from "../context/CartContext";
import api from "../services/api";
import { PageSkeleton } from "./PageSkeleton";
import { useMinimumLoading } from "./useMinimumLoading";

const PRODUCTS_PER_PAGE = 8;

export default function ProductList({
  showFilters = false,
  heading,
  eyebrow,
  description,
}) {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All products");
  const [sortOrder, setSortOrder] = useState("default");
  const [currentPage, setCurrentPage] = useState(1);
  const productSectionRef = useRef(null);

  const [loading, startLoading, finishLoading] = useMinimumLoading(true, 400);

  const [error, setError] = useState("");
  const { addToCart } = useContext(CartContext);

  // Fetch products from Django
  const fetchProducts = useCallback(async (isRetry = false) => {
    if (isRetry) {
      startLoading();
      setError("");
    }

    try {
      const response = await api.get("products/", {
        skipAuth: true,
        skipAuthRefresh: true,
      });
      setProducts(response.data);
    } catch (err) {
      setError(
        "We couldn't load the products. Check your connection and try again.",
      );
      console.error(err);
    } finally {
      finishLoading();
    }
  }, [startLoading, finishLoading]);

  useEffect(() => {
    let mounted = true;
    Promise.resolve().then(() => {
      if (mounted) {
        startLoading();
        fetchProducts();
      }
    });
    return () => {
      mounted = false;
    };
  }, [fetchProducts, startLoading]);

  // Get unique categories from the products
  const categories = [
    ...new Set(
      products.map((product) => product.category_name).filter(Boolean),
    ),
  ];

  // Filter products using search and selected category
  const filteredProducts = products.filter((product) => {
    if (!showFilters) return true;

    const searchText = search.trim().toLowerCase();

    const matchesSearch =
      product.name?.toLowerCase().includes(searchText) ||
      product.sku?.toLowerCase().includes(searchText);

    const matchesCategory =
      selectedCategory === "All products" ||
      product.category_name === selectedCategory;

    return matchesSearch && matchesCategory;
  });

  const displayedProducts = [...filteredProducts].sort((first, second) => {
    switch (sortOrder) {
      case "price-asc":
        return Number(first.price_tzs) - Number(second.price_tzs);
      case "price-desc":
        return Number(second.price_tzs) - Number(first.price_tzs);
      case "name-asc":
        return (first.name || "").localeCompare(second.name || "", undefined, {
          sensitivity: "base",
        });
      case "name-desc":
        return (second.name || "").localeCompare(first.name || "", undefined, {
          sensitivity: "base",
        });
      default:
        return 0;
    }
  });

  const totalPages = Math.ceil(displayedProducts.length / PRODUCTS_PER_PAGE);
  const pageProducts = showFilters
    ? displayedProducts.slice(
        (currentPage - 1) * PRODUCTS_PER_PAGE,
        currentPage * PRODUCTS_PER_PAGE,
      )
    : displayedProducts;

  function changeSearch(value) {
    setSearch(value);
    setCurrentPage(1);
  }

  function changeCategory(value) {
    setSelectedCategory(value);
    setCurrentPage(1);
  }

  function changeSort(value) {
    setSortOrder(value);
    setCurrentPage(1);
  }

  function changePage(page) {
    setCurrentPage(page);
    requestAnimationFrame(() => {
      productSectionRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    });
  }

  if (loading) {
    return <PageSkeleton type="products" />;
  }

  if (error) {
    return (
      <div className="state-card">
        <span className="state-icon">
          <RotateCw />
        </span>
        <h3>Products took a little detour</h3>
        <p>{error}</p>
        <button className="button button-dark" onClick={() => fetchProducts(true)}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="product-list-container">
      {showFilters && (
        <div className="product-toolbar">
          {heading && (
            <div className="product-toolbar-heading">
              {eyebrow && <span className="eyebrow">{eyebrow}</span>}
              <h1>{heading}</h1>
              {description && <p>{description}</p>}
            </div>
          )}
          <div className="product-toolbar-controls">
            <div className="product-search">
            <Search size={19} />
            <input
              type="search"
              aria-label="Search products by name or SKU"
              placeholder="Search phones and accessories..."
              value={search}
              onChange={(event) => changeSearch(event.target.value)}
            />

            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => changeSearch("")}
              >
                <X size={18} />
              </button>
            )}
          </div>
            <label className="product-category-select">
              <span className="visually-hidden">Filter by category</span>
              <select
                aria-label="Filter products by category"
                value={selectedCategory}
                onChange={(event) => changeCategory(event.target.value)}
              >
                <option value="All products">All categories</option>
                {categories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </label>
            <label className="product-sort-control">
              <span>Sort by</span>
              <select
                aria-label="Sort products"
                value={sortOrder}
                onChange={(event) => changeSort(event.target.value)}
              >
                <option value="default">Default</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="name-asc">Name: A to Z</option>
                <option value="name-desc">Name: Z to A</option>
              </select>
            </label>
          </div>
          <div className="product-results-info">
            {filteredProducts.length} product{filteredProducts.length !== 1 ? "s" : ""} found
          </div>
        </div>
      )}

      {/* Product grid */}
      {filteredProducts.length === 0 ? (
        <div className="state-card">
          {showFilters && products.length > 0 ? (
            <>
              <Search size={28} />
              <h3>No products match those filters</h3>
              <p>Try a different name or SKU, or choose another category.</p>
              {(search.trim() || selectedCategory !== "All products") && (
                <button
                  className="button button-dark"
                  onClick={() => {
                    changeSearch("");
                    changeCategory("All products");
                  }}
                >
                  Clear filters
                </button>
              )}
            </>
          ) : (
            <>
              <ShoppingBag size={28} />
              <h3>No products available yet</h3>
              <p>Check back soon for new arrivals.</p>
            </>
          )}
        </div>
      ) : (
        <div ref={productSectionRef} className="product-grid" id={showFilters ? "products-grid" : undefined}>
          {pageProducts.map((product, index) => {
            const image =
              product.images?.find((x) => x.is_primary)?.image ||
              product.images?.[0]?.image;

            return (
              <article
                className="product-card"
                key={product.id}
                style={{
                  animationDelay: `${Math.min(index, 8) * 55}ms`,
                }}
              >
                <Link className="product-visual" to={`/products/${product.id}`}>
                  {image ? (
                    <img src={image} alt={product.name} loading="lazy" />
                  ) : (
                    <div className="image-placeholder">
                      <ShoppingBag size={38} />
                    </div>
                  )}

                  <span className="view-chip">
                    Quick view <ArrowUpRight size={14} />
                  </span>
                </Link>

                <div className="product-info">
                  <div className="product-category">
                    {product.category_name || "ZAN PHONES PICK"}
                  </div>

                  <Link className="product-name" to={`/products/${product.id}`}>
                    {product.name}
                  </Link>

                  <div className="product-bottom">
                    <strong className="product-price">
                      TZS {Number(product.price_tzs).toLocaleString()}
                    </strong>

                    <button
                      className="add-button"
                      aria-label={`Add ${product.name} to bag`}
                      onClick={() => addToCart(product)}
                    >
                      <ShoppingBag size={17} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {showFilters && totalPages > 1 && (
        <nav className="product-pagination" aria-label="Product pages">
          <button
            className="pagination-direction"
            type="button"
            onClick={() => changePage(currentPage - 1)}
            disabled={currentPage === 1}
          >
            Previous
          </button>
          <div className="pagination-pages">
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
              <button
                key={page}
                type="button"
                className={page === currentPage ? "current" : ""}
                aria-label={`Go to page ${page}`}
                aria-current={page === currentPage ? "page" : undefined}
                onClick={() => changePage(page)}
              >
                {page}
              </button>
            ))}
          </div>
          <span className="pagination-current">Page {currentPage} of {totalPages}</span>
          <button
            className="pagination-direction"
            type="button"
            onClick={() => changePage(currentPage + 1)}
            disabled={currentPage === totalPages}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
