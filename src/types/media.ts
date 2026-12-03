export type MediaType = 'IMAGE' | 'VIDEO';

export interface UploadedMedia {
  url: string;
  type: MediaType;
}
