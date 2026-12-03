export interface Vehicle {
  id: string;
  brand: string;
  model: string;
  licensePlate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVehicleRequest {
  brand: string;
  model: string;
  licensePlate?: string | null;
}

export interface UpdateVehicleRequest {
  brand?: string;
  model?: string;
  licensePlate?: string | null;
}
