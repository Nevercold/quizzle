declare module '#auth-utils' {
  interface User {
    id: string
    name: string
    email: string
    isAdmin: boolean
  }

  interface SecureSessionData {
    /** Sent back to the OpenID provider on logout */
    idToken?: string
  }
}

export {}
