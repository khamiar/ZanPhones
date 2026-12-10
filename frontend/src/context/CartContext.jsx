import { createContext, useEffect, useState } from "react";

// eslint-disable-next-line react-refresh/only-export-components
export const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("zanphones-cart") || "[]");
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem("zanphones-cart", JSON.stringify(cart));
  }, [cart]);
  function addToCart(product) {
    setCart((previous) => {
      const found = previous.find((x) => x.id === product.id);
      return found
        ? previous.map((x) =>
            x.id === product.id ? { ...x, quantity: x.quantity + 1 } : x,
          )
        : [...previous, { ...product, quantity: 1 }];
    });
  }
  function updateQuantity(id, quantity) {
    if (quantity < 1) return;
    setCart((previous) =>
      previous.map((x) => (x.id === id ? { ...x, quantity } : x)),
    );
  }
  function removeFromCart(id) {
    setCart((previous) => previous.filter((x) => x.id !== id));
  }

  function clearCart() {
    setCart([]);
  }
  return (
    <CartContext.Provider
      value={{ cart, addToCart, updateQuantity, removeFromCart, clearCart }}
    >
      {children}
    </CartContext.Provider>
  );
}
