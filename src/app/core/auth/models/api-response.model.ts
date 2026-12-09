export interface ApiResponse<TData = unknown> {
  data: TData;
  success: boolean;
  message: string;
  statusCode: number;
  errors: string[];
}
