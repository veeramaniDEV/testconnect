
export interface ClientAssignOption {
    label: string;
    value: number;
}

export interface ClientAssignApiResponse<T> {
    success?: boolean;
    message?: string;
    data?: T;
    errors?: string[];
}

export interface ClientAssignment {
    id: number;
    userId: number;
    userName: string;
    clientId: number;
    clientName: string;
    processId: number;
    processName: string;
    managerUserId: number;
    reportingManagerName: string;
}

export interface SaveClientAssignmentRequest {
    id: number;
    userId: number;
    clientId: number;
    processId: number;
    managerUserId: number;
}
