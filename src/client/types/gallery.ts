import type { OrderStatus } from "@/shared/types/order";

export type Photo = {
  id: string;
  before: string;
  after: string;
  name: string;
};

export type Checkout = {
  status: OrderStatus;
  total: number;
};

export type Batch = {
  id: string;
  photos: Photo[];
  freeAvailable: boolean;
  checkout?: Checkout | null;
};
