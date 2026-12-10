import { useContext } from "react";
import { CartContext } from "../context/CartContext";

function CartTest() {
  const { cart, addToCart } = useContext(CartContext);

  const testProduct = {
    id: 100,
    name: "Samsung Galaxy",
    price_tzs: "800000.00",
  };

  return (
    <div className="container mt-4">
      <h3>Cart Test</h3>

      <button
        className="btn btn-primary"
        onClick={() => addToCart(testProduct)}
      >
        Add Samsung
      </button>

      <p className="mt-3">Cart Items: {cart.length}</p>

      {cart.map((item) => (
        <p key={item.id}>
          {item.name} — Quantity: {item.quantity}
        </p>
      ))}
    </div>
  );
}

export default CartTest;