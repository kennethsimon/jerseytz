export default function ShopLoading() {
  return (
    <div className="shell storefront-loading" role="status">
      <p>Loading jerseys…</p>
      <div className="product-grid" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index}>
            <div className="product-image" />
            <div className="loading-label" />
          </div>
        ))}
      </div>
    </div>
  );
}
