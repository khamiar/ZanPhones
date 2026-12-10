import { useContext } from "react";
import { CartContext } from "../context/CartContext";
export default function CartSummary() {
  const { cart } = useContext(CartContext);
  return (
    <span className="cart-count">
      {cart.reduce((n, item) => n + item.quantity, 0)}
    </span>
  );
}
