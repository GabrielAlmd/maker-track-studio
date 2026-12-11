import { createContext, useContext } from 'react';

export const UpdateContext = createContext(null);
export const useSoftwareUpdates = () => useContext(UpdateContext);
