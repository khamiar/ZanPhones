import ProductList from "../components/ProductList";
export default function ProductsPage() {
  return (
    <section className="catalog-section all-products">
      <ProductList
        showFilters
        eyebrow="THE ZAN PHONES COLLECTION"
        heading="All products"
        description="Find the right tech for your everyday."
      />
    </section>
  );
}
