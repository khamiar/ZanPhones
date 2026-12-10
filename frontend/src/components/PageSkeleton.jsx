export function PageSkeleton({ type = "content" }) {
  if (type === "products")
    return (
      <div className="product-grid" aria-label="Loading products">
        {Array.from({ length: 6 }, (_, i) => (
          <div className="product-card skeleton-card" key={i}>
            <div className="skeleton skeleton-product-image" />
            <div className="skeleton-body">
              <div className="skeleton skeleton-text skeleton-category" />
              <div className="skeleton skeleton-text skeleton-title" />
              <div className="skeleton skeleton-text skeleton-short" />
            </div>
          </div>
        ))}
      </div>
    );
  return (
    <div
      className={`page-skeleton page-skeleton-${type}`}
      aria-label="Loading page"
    >
      <div className="skeleton skeleton-block" />
      <div className="page-skeleton-lines">
        <div className="skeleton skeleton-text skeleton-title" />
        <div className="skeleton skeleton-text" />
        <div className="skeleton skeleton-text skeleton-short" />
        <div className="skeleton skeleton-block small" />
      </div>
    </div>
  );
}
