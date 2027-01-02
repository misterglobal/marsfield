import { createContext, useContext } from "react";

export interface UserInfo {
  id: string;
  email: string;
  name: string | null;
  plan?: string;
  creditsUsed?: number;
  creditsLimit?: number;
}

interface AuthContextType {
  user: UserInfo | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string) => Promise<void>;
  logout: () => void;
  openLogin: () => void;
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  login: async () => {},
  register: async () => {},
  logout: () => {},
  openLogin: () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}
