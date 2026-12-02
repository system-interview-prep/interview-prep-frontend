import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface User {
  userId: string;
  name: string;
  email: string;
}

interface UserState {
  currentUser: User | null;
  token: string | null;
  isAuthenticated: boolean;

  setUser: (user: User, token: string) => void;
  logout: () => void;
}

/** What survives a reload: never the token, which lives under one localStorage key (auth.service.ts). */
export const persistedUserState = (state: UserState) => ({
  currentUser: state.currentUser,
  isAuthenticated: state.isAuthenticated,
});

export const useUserStore = create<UserState>()(
  persist(
    set => ({
      currentUser: null,
      token: null,
      isAuthenticated: false,

      setUser: (user, token) =>
        set({ currentUser: user, token, isAuthenticated: true }),

      logout: () =>
        set({ currentUser: null, token: null, isAuthenticated: false }),
    }),
    {
      name: 'user-store',
      // The token lives in localStorage under one key (auth.service.ts); it
      // must not be persisted a second time here.
      partialize: persistedUserState,
    },
  ),
);
