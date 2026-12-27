import React, { createContext, useCallback, useContext, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { OptionSheet, cartErrorMessage, describeOptions, partnerPrices, useProductLines } from '@wag/ui-mobile';
import { cart } from '../store/cart';

/** Puts this many of one size of a product in the cart, and says so if the shop refuses. */
export function setCartQuantity(product: any, variantId: string | null, next: number) {
  const variant = describeOptions(product, partnerPrices).options.find((v) => v.id === variantId);
  cart.setQuantity(product.id, variantId, next, {
    productName: product.name,
    variantName: variant?.name ?? null,
    imageUrl: variant?.imageUrl ?? product.imageUrls?.[0] ?? null,
    unitPrice: Number(variant?.tradePrice ?? product.tradePrice),
    mrp: Number(variant?.mrp ?? product.mrp),
  }).catch((err) => Alert.alert('Cart not updated', cartErrorMessage(err)));
}

type Open = (product: any, onBeforeChange?: () => void) => void;
const DrawerContext = createContext<Open>(() => {});

/** Opens the drawer of sizes of the screen around it. */
export const useOptionDrawer = () => useContext(DrawerContext);

/**
 * One drawer of sizes for a whole screen of products, in place of one inside every card. Living outside the cards, it
 * also stays open while the card under it changes or scrolls away. `onCartPage`: "View cart" only has to close it.
 */
export function OptionDrawerProvider({ onCartPage = false, children }: { onCartPage?: boolean; children: React.ReactNode }) {
  const [choice, setChoice] = useState<{ product: any; before?: () => void } | null>(null);
  const [visible, setVisible] = useState(false);
  const open = useCallback<Open>((product, before) => { setChoice({ product, before }); setVisible(true); }, []);
  const close = () => setVisible(false);
  return (
    <DrawerContext.Provider value={open}>
      {children}
      {choice && (
        <Drawer
          key={choice.product.id}
          product={choice.product}
          before={choice.before}
          visible={visible}
          onClose={close}
          onViewCart={() => { close(); if (!onCartPage) router.push('/store/cart' as any); }}
        />
      )}
    </DrawerContext.Provider>
  );
}

function Drawer({ product, before, visible, onClose, onViewCart }: { product: any; before?: () => void; visible: boolean; onClose: () => void; onViewCart: () => void }) {
  const mine = useProductLines(cart, product.id);
  return (
    <OptionSheet
      product={product}
      visible={visible}
      quantityOf={(variantId) => mine.find((l) => l.variantId === variantId)?.quantity ?? 0}
      onChange={(variantId, _current, next) => { before?.(); setCartQuantity(product, variantId, next); }}
      onClose={onClose}
      onViewCart={onViewCart}
      prices={partnerPrices}
    />
  );
}
