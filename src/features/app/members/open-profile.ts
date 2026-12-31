"use client";

import { createContext, useContext } from "react";

/** Opens someone's profile sheet from anywhere in the app. Null outside it. */
export const OpenProfileContext = createContext<((userId: string, name: string) => void) | null>(null);
export const useOpenProfile = () => useContext(OpenProfileContext);
