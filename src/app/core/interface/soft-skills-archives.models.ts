// Adjust these property names to the exact backend DTO when it is available.
export interface SoftSkillsArchive {
  downId: number;
  meetingName: string;
  subjectName: string;
  fileName: string;
  orderNo: number;
  createdDate: string | null;
  createdBy: string;
  notes: string | null;
  active: number;
  hasFile: boolean;
}

export interface SaveSoftSkillsArchiveRequest {
  downId: number;
  meetingName: string;
  subjectName: string;
  orderNo: number;
  notes: string | null;
  active: number;
  file: File;
}

export interface ApiResponse<T> {
  success?: boolean;
  message?: string | null;
  data?: T | null;
  statusCode?: number;
}

export type ArchiveMode = 'add' | 'edit' | 'view';
