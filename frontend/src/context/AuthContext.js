import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { BrowserProvider } from "ethers";
import { getMe, getWalletLoginMessage, walletLogin as walletLoginApi } from "../services/api";

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

// The 2-factor step: after a correct password (or wallet signature) the backend
// emails a code and returns a temporary token. It is kept in sessionStorage so
// refreshing the code page doesn't lose it.
const OTP_KEY = "otpChallenge";

export const saveOtpChallenge = (data) => sessionStorage.setItem(OTP_KEY, JSON.stringify(data));
export const readOtpChallenge = () => {
  try {
    return JSON.parse(sessionStorage.getItem(OTP_KEY) || "null");
  } catch {
    return null;
  }
};
export const clearOtpChallenge = () => sessionStorage.removeItem(OTP_KEY);

// Asks MetaMask for the account, then signs the message returned by getMessage(address)
export const signWithMetaMask = async (getMessage) => {
  if (!window.ethereum) {
    throw new Error("MetaMask is not installed. Please install MetaMask browser extension to continue.");
  }

  let accounts;
  const provider = new BrowserProvider(window.ethereum);
  try {
    accounts = await provider.send("eth_requestAccounts", []);
  } catch (err) {
    if (err.code === 4001 || err.code === "ACTION_REJECTED") {
      throw new Error("You rejected the connection request. Please approve the MetaMask popup to continue.");
    }
    throw new Error("Failed to connect to MetaMask. Please make sure it is unlocked and try again.");
  }
  const walletAddress = accounts[0];

  let message;
  try {
    message = await getMessage(walletAddress);
  } catch (err) {
    throw new Error(err.response?.data?.message || "Failed to connect to server. Please check your internet connection.");
  }

  try {
    const signer = await provider.getSigner();
    const signature = await signer.signMessage(message);
    return { walletAddress, signature };
  } catch (err) {
    if (err.code === "ACTION_REJECTED" || err.code === 4001) {
      throw new Error("You rejected the signature request. Please sign the message in MetaMask to continue.");
    }
    throw new Error("Failed to sign the message. Please try again.");
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearSession = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
  };

  // On mount, check if user is already logged in via stored token
  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem("token");
      if (token) {
        try {
          const res = await getMe();
          setUser(res.data);
        } catch {
          clearSession();
        }
      }
      setLoading(false);
    };
    checkAuth();
  }, []);

  // Called after the email code is verified: { token, user }
  const completeLogin = ({ token, user: userData }) => {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(userData));
    clearOtpChallenge();
    setUser(userData);
    return userData;
  };

  // Replace the stored user after a profile change (account type, wallet)
  const updateUser = useCallback((userData) => {
    localStorage.setItem("user", JSON.stringify(userData));
    setUser(userData);
  }, []);

  // Reload the user from the server (e.g. to see if the admin verified them)
  const refreshUser = useCallback(async () => {
    const res = await getMe();
    updateUser(res.data);
    return res.data;
  }, [updateUser]);

  // Wallet login (only for wallets already linked to an account).
  // Returns the 2-factor challenge; the email code still has to be entered.
  const startWalletLogin = async () => {
    const { walletAddress, signature } = await signWithMetaMask(async (address) => {
      const res = await getWalletLoginMessage(address);
      return res.data.message;
    });
    try {
      const res = await walletLoginApi(walletAddress, signature);
      return res.data;
    } catch (err) {
      throw new Error(err.response?.data?.message || "Wallet login failed. Please try again.");
    }
  };

  const logout = () => {
    clearOtpChallenge();
    clearSession();
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, completeLogin, updateUser, refreshUser, startWalletLogin, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};
