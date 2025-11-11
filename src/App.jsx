import React, { useState, useEffect, useCallback, createContext, useContext } from 'react';
import { LogIn, LogOut, User, LayoutDashboard, Eye, Pencil, Trash2, PlusCircle, AlertCircle, RefreshCw, XCircle, UserPlus, ShieldAlert, CheckCircle, Save, SquareUser, Link, Calendar, Hash } from 'lucide-react';

// --- 1. Role and Permission Matrix Configuration (The Core of RBAC) ---

const ROLES = {
  ADMIN: 'admin',
  EDITOR: 'editor',
  VIEWER: 'viewer',
  PENDING: 'pending', // Role for users awaiting approval
};

// Define explicit permissions. Permissions follow the pattern: <Resource>:<Action>
const PERMISSIONS = {
  // PENDING users intentionally excluded from most actions
  'posts:read': [ROLES.ADMIN, ROLES.EDITOR, ROLES.VIEWER],
  'posts:create': [ROLES.ADMIN, ROLES.EDITOR],
  'posts:update:own': [ROLES.ADMIN, ROLES.EDITOR],
  'posts:update:all': [ROLES.ADMIN],
  'posts:delete:own': [ROLES.ADMIN, ROLES.EDITOR],
  'posts:delete:all': [ROLES.ADMIN],
  'users:manage': [ROLES.ADMIN], // Admin actions
};

/**
 * Utility function to check if a user role has a specific permission.
 * @param {string} role - The user's role.
 * @param {string} permission - The permission key (e.g., 'posts:create').
 * @returns {boolean}
 */
const checkPermission = (role, permission) => {
  if (!PERMISSIONS[permission]) {
    // Deny-by-default behavior
    console.warn(`Permission '${permission}' is not defined in the matrix.`);
    return false;
  }
  return PERMISSIONS[permission].includes(role);
};

// --- 2. Mock Data and Services (Simulating Backend Logic) ---

// MOCK_USERS must be mutable to allow new signups and role changes
let MOCK_USERS = [
  { id: 'user-001-admin', name: 'Alice', role: ROLES.ADMIN, username: 'alice', status: 'approved' },
  { id: 'user-002-editor', name: 'Bob', role: ROLES.EDITOR, username: 'bob', status: 'approved' },
  { id: 'user-003-viewer', name: 'Charlie', role: ROLES.VIEWER, username: 'charlie', status: 'approved' },
  { id: 'user-004-editor', name: 'Dave', role: ROLES.EDITOR, username: 'dave', status: 'approved' },
];

let MOCK_POSTS = [
  { id: 101, title: 'Admin Global Policy Update', content: 'Only Admins can delete this post. This is a critical security memo.', authorId: 'user-001-admin', timestamp: Date.now() - 86400000 * 3 },
  { id: 102, title: 'Editor A: My First Article', content: 'This content is owned by Editor A (Bob). Bob can edit and delete this article, but not others.', authorId: 'user-002-editor', timestamp: Date.now() - 86400000 * 2 },
  { id: 103, title: 'Editor B: Community Guide', content: 'A guide written by a different editor (Dave). Bob cannot modify this post.', authorId: 'user-004-editor', timestamp: Date.now() - 86400000 },
  { id: 104, title: 'Public Announcement', content: 'This is visible to all roles, even Viewers. Viewers cannot edit or delete anything.', authorId: 'user-001-admin', timestamp: Date.now() },
];

const findUserById = (userId) => MOCK_USERS.find(u => u.id === userId);

const AuthService = {
  async login(username, password) {
    if (password !== 'password') {
      throw new Error('Invalid credentials: Incorrect password.');
    }

    const user = MOCK_USERS.find(u => u.username === username);

    if (user) {
      if (user.status !== 'approved') {
        // Prevent login for pending accounts
        throw new Error(`Account pending approval. Current status: ${user.status.toUpperCase()}. Please contact an Admin.`);
      }
      // Return user data (JWT claims simulation)
      return { id: user.id, name: user.name, role: user.role };
    }
    throw new Error('Invalid credentials: User not found.');
  },

  async signup(name, username, password) {
    if (password !== 'password') {
        throw new Error('For this demo, the password must be "password".');
    }
    if (MOCK_USERS.some(u => u.username === username)) {
        throw new Error(`Username "${username}" already taken.`);
    }

    const newUserId = `user-new-${MOCK_USERS.length + 1}`;
    
    const newUser = { 
        id: newUserId, 
        name: name, 
        role: ROLES.PENDING, // Assign PENDING role
        username: username,
        status: 'pending' // Set status to pending
    };
    
    MOCK_USERS.push(newUser);
    console.log(`New user signed up: ${username} with PENDING status.`);
    
    return { success: true, message: "Account created. Awaiting Admin approval." };
  },

  /**
   * Admin action to approve and assign a role.
   * Note: MOCK_USERS is mutated here.
   */
  async updateUserRole(adminRole, userId, newRole) {
    if (adminRole !== ROLES.ADMIN) {
        throw new Error("403 Forbidden: Only Admins can manage roles.");
    }
    const userIndex = MOCK_USERS.findIndex(u => u.id === userId);
    if (userIndex === -1) {
        throw new Error('User not found.');
    }

    // Update role and status
    MOCK_USERS[userIndex].role = newRole;
    MOCK_USERS[userIndex].status = 'approved';
    
    console.log(`[ADMIN ACTION] User ${userId} approved and assigned role: ${newRole}`);

    return MOCK_USERS[userIndex];
  }
};

const PostService = {
  async fetchPosts(role, userId) {
    if (!checkPermission(role, 'posts:read')) {
      return [];
    }
    
    let filteredPosts = MOCK_POSTS.map(post => ({ 
        ...post, 
        isEditable: false, 
        isDeletable: false,
        author: findUserById(post.authorId) // Include author info
    }));

    if (role === ROLES.ADMIN) {
      // Admin: Can edit/delete all (posts:update:all, posts:delete:all)
      filteredPosts = filteredPosts.map(post => ({
        ...post,
        isEditable: true, 
        isDeletable: true 
      }));
    } else if (role === ROLES.EDITOR) {
      // Editor: Can read all, but only modify own content (posts:update:own, posts:delete:own)
      filteredPosts = filteredPosts.map(post => {
        const isOwner = post.authorId === userId;
        return {
          ...post,
          isEditable: isOwner && checkPermission(role, 'posts:update:own'),
          isDeletable: isOwner && checkPermission(role, 'posts:delete:own')
        };
      });
    } else if (role === ROLES.VIEWER) {
      // Viewer: Read-only
      filteredPosts = filteredPosts.map(post => ({
        ...post,
        isEditable: false,
        isDeletable: false
      }));
    }

    // Sort by timestamp for relevance
    return filteredPosts.sort((a, b) => b.timestamp - a.timestamp);
  },
  
  async updatePost(role, userId, updatedPost) {
    const postIndex = MOCK_POSTS.findIndex(p => p.id === updatedPost.id);

    if (postIndex === -1) {
        throw new Error('404: Post not found.');
    }

    const postToUpdate = MOCK_POSTS[postIndex];
    const isOwner = postToUpdate.authorId === userId;
    let allowed = false;

    // API Enforcement: Check permissions authoritative on the server-side
    if (checkPermission(role, 'posts:update:all')) {
        allowed = true; 
    } else if (isOwner && checkPermission(role, 'posts:update:own')) {
        allowed = true; 
    }

    if (!allowed) {
        console.error(`[LOG] 403 Forbidden: User ${userId} (${role}) attempted to update post ${updatedPost.id} (Owner: ${postToUpdate.authorId}).`);
        throw new Error(`403 Forbidden: You do not have permission to update this content.`);
    }

    MOCK_POSTS[postIndex] = { ...postToUpdate, title: updatedPost.title, content: updatedPost.content, timestamp: Date.now() };
    return MOCK_POSTS[postIndex];
  },

  async deletePost(role, userId, postId) {
    const postToDelete = MOCK_POSTS.find(p => p.id === postId);

    if (!postToDelete) {
      throw new Error('404: Post not found.');
    }

    const isOwner = postToDelete.authorId === userId;
    let allowed = false;

    // API Enforcement: Check permissions authoritative on the server-side
    if (checkPermission(role, 'posts:delete:all')) {
      allowed = true;
    } 
    else if (isOwner && checkPermission(role, 'posts:delete:own')) {
      allowed = true;
    }

    if (!allowed) {
      console.error(`[LOG] 403 Forbidden: User ${userId} (${role}) attempted to delete post ${postId} (Owner: ${postToDelete.authorId}).`);
      throw new Error(`403 Forbidden: You do not have permission to delete this content.`);
    }

    MOCK_POSTS = MOCK_POSTS.filter(p => p.id !== postId);
    return true;
  }
};

// --- 3. React Context and Hooks for State Management ---

const AuthContext = createContext();

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [userListVersion, setUserListVersion] = useState(0); 

  useEffect(() => {
    setIsAuthReady(true);
  }, []);

  const forceUserListUpdate = useCallback(() => {
    setUserListVersion(prev => prev + 1);
  }, []);

  const login = useCallback(async (username, password) => {
    try {
      const userData = await AuthService.login(username, password);
      setUser(userData);
      console.log(`User logged in as: ${userData.role}`);
    } catch (error) {
      throw new Error(error.message);
    }
  }, []);
  
  const signup = useCallback(async (name, username, password) => {
    try {
      const response = await AuthService.signup(name, username, password);
      forceUserListUpdate(); // Update list on successful signup
      return response;
    } catch (error) {
      throw new Error(error.message);
    }
  }, [forceUserListUpdate]);

  const updateRole = useCallback(async (userId, newRole) => {
    if (!user || user.role !== ROLES.ADMIN) { 
        throw new Error("403 Forbidden: Only Admins can manage roles.");
    }
    try {
        const updatedUser = await AuthService.updateUserRole(user.role, userId, newRole);
        // If the user being updated is the currently logged-in user, refresh their status
        if (user.id === updatedUser.id) {
            setUser({ ...user, role: updatedUser.role, name: updatedUser.name });
        }
        forceUserListUpdate(); // Update list on successful role change
    } catch (error) {
        console.error("Role update failed:", error.message);
        throw new Error(error.message);
    }
  }, [user, forceUserListUpdate]);


  const logout = useCallback(() => {
    setUser(null);
    console.log('User logged out.');
  }, []);

  const hasPermission = useCallback((permission) => {
    if (!user) return false;
    return checkPermission(user.role, permission);
  }, [user]);

  const value = {
    user,
    isAuthReady,
    login,
    logout,
    signup,
    updateRole,
    userListVersion,
    hasPermission, 
    ROLES,
  };

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
};

const useAuth = () => useContext(AuthContext);
// --- 4. Main Application Components ---

/**
 * Helper to display mock credentials and registered user list
 */
const UserListDisplay = () => {
    const { userListVersion, ROLES } = useAuth(); // Use userListVersion to trigger re-render
    const users = [...MOCK_USERS].sort((a, b) => {
        // Sort pending users to the top
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return a.username.localeCompare(b.username);
    });

    const getRoleColor = (role) => {
        switch(role) {
            case ROLES.ADMIN: return 'bg-red-600';
            case ROLES.EDITOR: return 'bg-blue-600';
            case ROLES.VIEWER: return 'bg-green-600';
            default: return 'bg-gray-400';
        }
    }

    return (
        <div key={userListVersion} className="mt-6 p-4 bg-gray-900/50 backdrop-blur-lg border border-gray-700 rounded-xl text-sm text-gray-400 shadow-inner">
            <p className="font-semibold mb-3 text-indigo-400 flex items-center">
                <SquareUser className="w-4 h-4 mr-2" /> Registered Accounts (Password is 'password')
            </p>
            <div className="space-y-2">
                {users.map(u => (
                    <div key={u.id} className="flex justify-between items-center text-xs p-2 bg-gray-800/60 rounded-lg border border-gray-700 transition duration-150 hover:bg-gray-800">
                        <div className="flex items-center space-x-2">
                            {u.status === 'pending' && <ShieldAlert className="w-4 h-4 text-red-400" title="Awaiting Approval" />}
                            <span className={`font-medium text-sm ${u.status === 'pending' ? 'text-red-400' : 'text-gray-100'}`}>
                                {u.username}
                            </span>
                        </div>
                        <div className="flex items-center space-x-2">
                            <span className={`px-3 py-1 rounded-full text-white text-xs font-semibold ${getRoleColor(u.role)}`}>
                                {u.role.toUpperCase()}
                            </span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

/**
 * Signup Form Component
 */
const SignupForm = ({ signup, onSwitchToLogin }) => {
    const [name, setName] = useState('');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [signupError, setSignupError] = useState('');
    const [signupSuccess, setSignupSuccess] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSignupError('');
        setSignupSuccess('');

        if (!name || !username || !password) {
            setSignupError("Please fill out all fields.");
            return;
        }

        try {
            const response = await signup(name, username, password); 
            setSignupSuccess(response.message);
            // Clear form after success
            setName('');
            setUsername('');
            setPassword('');
        } catch (error) {
            setSignupError(error.message);
        }
    };

    return (
        <div className="space-y-6">
            <h2 className="text-3xl font-bold text-center text-white flex items-center justify-center">
                <UserPlus className="w-7 h-7 mr-3 text-green-400" /> Create Account
            </h2>

            {signupError && (
                <div className="flex items-center p-3 mb-4 bg-red-900/50 text-red-300 border border-red-700 rounded-lg">
                    <AlertCircle className="w-5 h-5 mr-2" />
                    <span className="font-medium">{signupError}</span>
                </div>
            )}
            
            {signupSuccess && (
                <div className="flex items-center p-3 mb-4 bg-green-900/50 text-green-300 border border-green-700 rounded-lg">
                    <CheckCircle className="w-5 h-5 mr-2" />
                    <span className="font-medium">{signupSuccess}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1" htmlFor="name">Full Name</label>
                    <input
                        id="name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder:text-gray-500 focus:ring-green-500 focus:border-green-500 transition duration-150"
                        placeholder="Your Name"
                    />
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1" htmlFor="username">Username (Unique)</label>
                    <input
                        id="username"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder:text-gray-500 focus:ring-green-500 focus:border-green-500 transition duration-150"
                        placeholder="e.g., new_author"
                    />
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1" htmlFor="password">Password</label>
                    <input
                        id="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder:text-gray-500 focus:ring-green-500 focus:border-green-500 transition duration-150"
                        placeholder="password (for demo)"
                    />
                </div>
                
                <button
                    type="submit"
                    className="w-full flex items-center justify-center px-6 py-3 text-lg font-medium rounded-xl bg-green-600 text-white hover:bg-green-700 transition duration-200 shadow-lg focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500"
                >
                    <UserPlus className="w-5 h-5 mr-3" /> Register Account (Pending Role)
                </button>
            </form>

            <button
                onClick={onSwitchToLogin}
                className="w-full text-sm text-indigo-400 hover:text-indigo-300 transition duration-150 mt-4"
            >
                Already have an approved account? Sign In
            </button>
        </div>
    );
};


/**
 * Login Form Component
 */
const LoginForm = ({ login, onSwitchToSignup }) => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [loginError, setLoginError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoginError('');

        if (!username || !password) {
            setLoginError("Please enter both username and password.");
            return;
        }

        try {
            await login(username, password); 
        } catch (error) {
            setLoginError(error.message);
        }
    };
    
    return (
        <div className="space-y-6">
            <h2 className="text-3xl font-bold text-center text-white flex items-center justify-center">
                <LogIn className="w-7 h-7 mr-3 text-indigo-400" /> Secure Login
            </h2>

            {loginError && (
                <div className="flex items-center p-3 mb-4 bg-red-900/50 text-red-300 border border-red-700 rounded-lg">
                    <AlertCircle className="w-5 h-5 mr-2" />
                    <span className="font-medium">{loginError}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1" htmlFor="username">Username</label>
                    <input
                        id="username"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder:text-gray-500 focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
                        placeholder="e.g., alice, bob, or charlie"
                    />
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1" htmlFor="password">Password</label>
                    <input
                        id="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder:text-gray-500 focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
                        placeholder="password"
                    />
                </div>
                
                <button
                    type="submit"
                    className="w-full flex items-center justify-center px-6 py-3 text-lg font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition duration-200 shadow-lg focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                >
                    <LogIn className="w-5 h-5 mr-3" /> Sign In
                </button>
            </form>
            <button
                onClick={onSwitchToSignup}
                className="w-full text-sm text-indigo-400 hover:text-indigo-300 transition duration-150 mt-4"
            >
                Need an account? Sign Up Now
            </button>
        </div>
    );
};


/**
 * Component for the initial Login View (handles both Login and Signup forms).
 */
const LoginPage = () => {
    const { login, signup } = useAuth();
    const [currentView, setCurrentView] = useState('login'); // 'login' or 'signup'
    
    return (
        <div className="w-full max-w-md">
            {/* The "Shaded" Card */}
            <div className="bg-gray-900/50 backdrop-blur-lg border border-gray-700 p-8 rounded-xl shadow-2xl">
                {currentView === 'login' ? (
                    <LoginForm 
                        login={login} 
                        onSwitchToSignup={() => setCurrentView('signup')} 
                    />
                ) : (
                    <SignupForm 
                        signup={signup} 
                        onSwitchToLogin={() => setCurrentView('login')} 
                    />
                )}
            </div>
            
            {/* User list below the card */}
            <UserListDisplay />
        </div>
    );
};


/**
 * Helper component for displaying Access Denied message.
 */
const AccessDenied = ({ feature }) => (
  <div className="flex flex-col items-center justify-center p-10 bg-red-50 text-red-700 border-2 border-dashed border-red-300 rounded-xl shadow-inner my-8">
    <XCircle className="w-12 h-12 mb-4" />
    <h3 className="text-2xl font-bold">Access Denied</h3>
    <p className="text-center mt-2 text-lg">
      Your current role does not have the required permissions to access the *{feature}* feature.
    </p>
  </div>
);

/**
 * Component to simulate the Admin Panel.
 * Uses role-based component guarding.
 */
const AdminPanel = () => {
  const { user, hasPermission, updateRole, ROLES, userListVersion } = useAuth();
  const [auditLog, setAuditLog] = useState([
    { id: 1, action: 'System initialized initial mock roles.', timestamp: new Date().toLocaleTimeString() }
  ]);
  const [roleAssignmentError, setRoleAssignmentError] = useState(null);
  const [roleAssignments, setRoleAssignments] = useState({});

  // Initialize role assignments when the component mounts or user list changes
  useEffect(() => {
    const initialAssignments = {};
    MOCK_USERS.forEach(u => {
      initialAssignments[u.id] = u.role;
    });
    setRoleAssignments(initialAssignments);
  }, [userListVersion]);
  
  // Clone MOCK_USERS to ensure React tracks changes
  const usersToDisplay = [...MOCK_USERS]; 

  // Component-level Guard: The component will not even render if permission is missing.
  if (!user || !hasPermission('users:manage')) {
    return <AccessDenied feature="Admin Management" />;
  }

  const handleRoleChange = (userId, newRole) => {
    setRoleAssignments(prev => ({ ...prev, [userId]: newRole }));
  };

  const handleRoleAssignment = async (targetUserId) => {
    setRoleAssignmentError(null);
    const newRole = roleAssignments[targetUserId];
    const currentUser = MOCK_USERS.find(u => u.id === targetUserId);
    
    if (!currentUser) return;

    // Check if the role is actually changing or if we are approving a pending user
    if (newRole === currentUser.role && currentUser.role !== ROLES.PENDING && currentUser.status === 'approved') return; 

    try {
        await updateRole(targetUserId, newRole);
        // Add action to the audit log
        setAuditLog(prev => [
            ...prev,
            { id: prev.length + 1, action: `Admin ${user.name} approved/assigned role ${newRole.toUpperCase()} to user ${targetUserId}`, timestamp: new Date().toLocaleTimeString() }
        ]);
    } catch (e) {
        setRoleAssignmentError(e.message);
    }
  };

  const getRoleColor = (role) => {
    switch(role) {
        case ROLES.ADMIN: return 'bg-red-500';
        case ROLES.EDITOR: return 'bg-blue-500';
        case ROLES.VIEWER: return 'bg-green-500';
        case ROLES.PENDING: return 'bg-yellow-500';
        default: return 'bg-gray-500';
    }
  }

  return (
    <div className="p-6 bg-white border border-gray-200 rounded-xl shadow-lg">
      <h2 className="text-2xl font-bold mb-4 text-indigo-700 flex items-center">
        <LayoutDashboard className="w-6 h-6 mr-2" />
        Admin Control Panel
      </h2>
      <p className="text-gray-600 mb-6 border-b pb-4">
        This panel demonstrates *UI Guarding* and *API Enforcement* for role management. Only *Admin* users have the users:manage permission to view and interact here.
      </p>

      {roleAssignmentError && (
          <div className="flex items-center p-3 mb-4 bg-red-100 text-red-700 border border-red-300 rounded-lg">
              <AlertCircle className="w-5 h-5 mr-2" />
              <span className="font-medium">{roleAssignmentError}</span>
          </div>
      )}

      <div className="space-y-4" key={userListVersion}>
        <div className="grid grid-cols-12 font-bold text-sm text-gray-600 pb-2 border-b-2 border-gray-100">
            <div className="col-span-4">User Details</div>
            <div className="col-span-3 text-center">Status</div>
            <div className="col-span-5 text-right">Actions</div>
        </div>
        {usersToDisplay.map(u => (
          <div 
            key={u.id} 
            className={`grid grid-cols-12 items-center gap-3 p-3 rounded-lg border transition duration-150 ${
                u.status === 'pending' ? 'bg-yellow-50 border-yellow-300 hover:bg-yellow-100' : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
            }`}
          >
            {/* User Details */}
            <div className="col-span-4 flex flex-col min-w-0">
              <p className="font-semibold text-gray-800 truncate">{u.name}</p> 
              <p className="text-xs text-gray-500 truncate">@{u.username}</p>
            </div>

            {/* Status */}
            <div className="col-span-3 text-center">
                <span className={`px-3 py-1 rounded-full text-white text-xs font-semibold ${getRoleColor(u.role)}`}>
                    {u.role.toUpperCase()}
                </span>
            </div>


            {/* Role Assignment Controls */}
            <div className="col-span-5 flex justify-end items-center space-x-2">
            {u.id !== user.id ? ( // Prevent admin from changing their own role in this demo
                <>
                    <select 
                        value={roleAssignments[u.id] || u.role}
                        onChange={(e) => handleRoleChange(u.id, e.target.value)}
                        disabled={u.status !== 'pending'} // Only allow role change for pending status in this limited demo flow
                        className={`px-3 py-2 border rounded-lg bg-white text-gray-700 text-sm focus:ring-indigo-500 focus:border-indigo-500 ${u.status !== 'pending' ? 'opacity-60' : ''}`}
                    >
                        <option value={ROLES.EDITOR}>Editor</option>
                        <option value={ROLES.VIEWER}>Viewer</option>
                        <option value={ROLES.ADMIN}>Admin</option>
                    </select>
                    {u.status === 'pending' && (
                        <button
                            onClick={() => handleRoleAssignment(u.id)}
                            className="flex items-center px-3 py-2 text-sm font-medium rounded-lg bg-green-600 text-white hover:bg-green-700 transition duration-150 shadow-md"
                        >
                            <CheckCircle className="w-4 h-4 mr-1" /> Approve
                        </button>
                    )}
                     {u.status === 'approved' && (
                        <span className="text-gray-500 text-sm font-medium">Approved</span>
                    )}
                </>
            ) : (
                <span className="text-indigo-600 text-sm font-medium">
                    (You)
                </span>
            )}
            </div>
          </div>
        ))}
      </div>

      <h3 className="text-xl font-semibold mt-8 mb-3 text-gray-700 flex items-center border-t pt-4">
        <Calendar className='w-5 h-5 mr-2' /> Audit Log (Authorization Metrics)
      </h3>
      <div className="bg-gray-100 p-4 rounded max-h-60 overflow-y-auto border">
        {auditLog.slice().reverse().map(log => (
          <p key={log.id} className="text-sm text-gray-600 border-b last:border-b-0 py-2">
            <span className="font-mono text-xs text-gray-500 mr-2">[{log.timestamp}]</span> {log.action}
          </p>
        ))}
      </div>
    </div>
  );
};
/**
 * Modal for editing a post.
 */
const EditPostModal = ({ post, onSave, onClose }) => {
    const [title, setTitle] = useState(post.title);
    const [content, setContent] = useState(post.content);
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsSaving(true);
        setSaveError(null);
        try {
            await onSave({ ...post, title, content });
            onClose();
        } catch (error) {
            setSaveError(error.message);
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 z-50 flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-indigo-50">
                    <h3 className="text-xl font-bold text-indigo-700 flex items-center">
                        <Pencil className="w-5 h-5 mr-2" /> Edit Post: <span className='text-gray-500 ml-2'>#{post.id}</span>
                    </h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition duration-150">
                        <XCircle className="w-6 h-6" />
                    </button>
                </div>
                
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {saveError && (
                        <div className="flex items-center p-3 bg-red-100 text-red-700 border border-red-300 rounded-lg">
                            <AlertCircle className="w-5 h-5 mr-2" />
                            <span className="font-medium">{saveError}</span>
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="edit-title">Title</label>
                        <input
                            id="edit-title"
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="edit-content">Content</label>
                        <textarea
                            id="edit-content"
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            rows="5"
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
                            required
                        ></textarea>
                    </div>

                    <div className="flex justify-end space-x-3 border-t pt-4">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-sm font-medium rounded-lg bg-gray-200 text-gray-700 hover:bg-gray-300 transition duration-150"
                            disabled={isSaving}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className={`flex items-center px-4 py-2 text-sm font-medium rounded-lg text-white transition duration-150 shadow-md ${
                                isSaving ? 'bg-indigo-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700'
                            }`}
                            disabled={isSaving}
                        >
                            {isSaving ? (
                                <>
                                    <RefreshCw className="w-4 h-4 mr-1 animate-spin" /> Saving...
                                </>
                            ) : (
                                <>
                                    <Save className="w-4 h-4 mr-1" /> Save Changes
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};


/**
 * Individual Post Card.
 */
const PostCard = ({ post, onDelete, onEdit }) => {
  const { user, ROLES } = useAuth();
  const [tooltip, setTooltip] = useState('');

  const handleDelete = () => onDelete(post.id);
  const handleEdit = () => {
    if (post.isEditable) {
        onEdit(post);
    }
  };

  const getRoleColor = (role) => {
    switch(role) {
        case ROLES.ADMIN: return 'bg-red-500';
        case ROLES.EDITOR: return 'bg-blue-500';
        case ROLES.VIEWER: return 'bg-green-500';
        default: return 'bg-gray-500';
    }
  }

  const getTooltip = (action) => {
    if (!user) return 'Must be logged in.';
    if (user.role === ROLES.PENDING) return `Role "${ROLES.PENDING}" is read-only.`;
    if (!post.author) return 'Error: Author not found.';
    
    // Check specific ownership/permission failure
    const requiredPermission = action === 'edit' ? 'update' : 'delete';
    
    if (post.authorId !== user.id) {
        // Not the owner, check for *all* permission
        if (checkPermission(user.role, `posts:${requiredPermission}:all`)) {
            // Should be allowed, tooltip should not be visible
            return '';
        }
        return `Forbidden: Only Admins can ${requiredPermission} others' content (posts:${requiredPermission}:all). Editors/Viewers are restricted (Ownership Check).`;
    }
    
    // Is the owner, but doesn't have *own* permission (e.g. Viewer trying to edit own)
    if (!checkPermission(user.role, `posts:${requiredPermission}:own`)) {
        return `Forbidden: Your role (${user.role.toUpperCase()}) does not have permission for this action (posts:${requiredPermission}:own).`;
    }

    return ''; // Should not be reached if allowed
  };

  const handleMouseEnter = (action) => {
    const isAllowed = action === 'edit' ? post.isEditable : post.isDeletable;
    if (!isAllowed) {
      setTooltip(getTooltip(action));
    } else {
      setTooltip('');
    }
  };
  
  const formattedDate = new Date(post.timestamp).toLocaleDateString("en-US", {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });

  return (
    <div className="p-5 bg-white border border-gray-200 rounded-xl shadow-md flex flex-col justify-between transition duration-300 hover:shadow-lg">
        <div>
            <h3 className="text-xl font-bold text-gray-800 mb-2 flex items-center">
                <Link className="w-5 h-5 mr-2 text-indigo-500" />
                {post.title}
            </h3>
            <div className="flex items-center space-x-3 text-xs text-gray-500 mb-3 border-b pb-2">
                <span className='flex items-center'><Hash className='w-3 h-3 mr-1' /> {post.id}</span>
                <span className='flex items-center'><Calendar className='w-3 h-3 mr-1' /> {formattedDate}</span>
            </div>
            
            <p className="text-sm text-gray-700 mb-4 line-clamp-3">{post.content}</p>
        </div>
      
        <div>
            <div className="flex items-center justify-between mb-4">
                <p className="text-xs text-gray-500">
                    Author: 
                    <span className="font-semibold text-gray-800 ml-1">{post.author?.name || 'Unknown'}</span>
                </p>
                <span className={`px-2 py-0.5 rounded-full text-white text-xs font-semibold ${getRoleColor(post.author?.role)}`}>
                    {post.author?.role.toUpperCase() || 'N/A'}
                </span>
            </div>

            <div className="flex space-x-3 border-t pt-3">
                {/* EDIT BUTTON (Update/UpdateOwn Enforcement) */}
                <div className="relative" onMouseEnter={() => handleMouseEnter('edit')} onMouseLeave={() => setTooltip('')}>
                    <button
                        onClick={handleEdit}
                        disabled={!post.isEditable}
                        className={`flex items-center text-sm px-3 py-1.5 rounded-lg font-medium transition duration-150 shadow-sm ${
                            post.isEditable
                                ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                                : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                        }`}
                    >
                        <Pencil className="w-4 h-4 mr-1" /> Edit
                    </button>
                    {tooltip && post.isEditable === false && (
                        <div className="absolute z-10 p-2 text-xs text-white bg-red-600 rounded -top-10 left-1/2 transform -translate-x-1/2 whitespace-nowrap opacity-95 pointer-events-none">
                            {tooltip}
                        </div>
                    )}
                </div>

                {/* DELETE BUTTON (Delete/DeleteOwn Enforcement) */}
                <div className="relative" onMouseEnter={() => handleMouseEnter('delete')} onMouseLeave={() => setTooltip('')}>
                    <button
                        onClick={handleDelete}
                        disabled={!post.isDeletable}
                        className={`flex items-center text-sm px-3 py-1.5 rounded-lg font-medium transition duration-150 shadow-sm ${
                            post.isDeletable
                                ? 'bg-red-600 text-white hover:bg-red-700'
                                : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                        }`}
                    >
                        <Trash2 className="w-4 h-4 mr-1" /> Delete
                    </button>
                    {tooltip && post.isDeletable === false && (
                        <div className="absolute z-10 p-2 text-xs text-white bg-red-600 rounded -top-10 left-1/2 transform -translate-x-1/2 whitespace-nowrap opacity-95 pointer-events-none">
                            {tooltip}
                        </div>
                    )}
                </div>
            </div>
        </div>
    </div>
  );
};


/**
 * Main application component wrapping everything.
 */
const AppContent = () => {
  const { user, hasPermission, logout, ROLES } = useAuth();
  const [posts, setPosts] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('posts');
  const [postToEdit, setPostToEdit] = useState(null); 
  const [postCreationError, setPostCreationError] = useState(null);

  // --- Data Fetching Logic (Data Scoping Simulation) ---

  const fetchPosts = useCallback(async () => {
    if (!user) {
      setPosts([]);
      return;
    }
    // Prevent PENDING users from running read queries 
    if (user.role === ROLES.PENDING) {
        setPosts([]);
        return;
    }
    
    setIsLoading(true);
    setError(null);
    try {
      const fetchedPosts = await PostService.fetchPosts(user.role, user.id);
      setPosts(fetchedPosts);
    } catch (e) {
      setError(`Failed to fetch posts: ${e.message}`);
      setPosts([]);
    } finally {
      setIsLoading(false);
    }
  }, [user, ROLES.PENDING]);

  useEffect(() => {
    if (user && activeTab === 'posts') {
        fetchPosts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPosts, user, activeTab]);

  // --- API Action Handlers (API Enforcement Simulation) ---

  const handleDelete = async (postId) => {
    if (!user) return;

    try {
      await PostService.deletePost(user.role, user.id, postId);
      console.log(`Successfully deleted post ${postId}.`);
      fetchPosts();
    } catch (e) {
      console.error('Delete operation failed:', e.message);
      setError(e.message);
    }
  };

  const handleUpdate = async (updatedPost) => {
    if (!user) return;
    setError(null);
    try {
        await PostService.updatePost(user.role, user.id, updatedPost);
        console.log(`Successfully updated post ${updatedPost.id}.`);
        fetchPosts(); // Refetch to show changes
    } catch (e) {
        // This error will be handled by the modal's error state
        console.error('Update operation failed:', e.message);
        throw e; // Re-throw so modal can catch and display error
    }
  };


  const handleCreatePost = () => {
    if (!user || !hasPermission('posts:create')) {
      setPostCreationError("403 Forbidden: You lack the 'posts:create' permission.");
      return;
    }
    setPostCreationError(null);
    
    // Simulate creation
    const newId = MOCK_POSTS.length + 101;

    const newPost = {
      id: newId,
      title: `New Post by ${user.name}`,
      content: `This is a brand new piece of content created by user ${user.id} at ${new Date().toLocaleTimeString()}.`,
      authorId: user.id,
      timestamp: Date.now()
    };
    MOCK_POSTS.push(newPost);
    console.log(`Post created: ${newId}`);
    fetchPosts();
  }

  const handleEdit = (post) => {
    if (post.isEditable) {
      setPostToEdit(post);
    } else {
      setError('Cannot edit: Permissions denied by server logic (API Enforcement).');
    }
  }

  const closeEditModal = () => setPostToEdit(null);


  // --- UI Rendering ---
  
  if (!user) {
      return (
          // This creates the centered, dark-themed background
          <div className="flex items-center justify-center min-h-screen p-4 bg-gray-950 text-gray-300 font-inter">
              <LoginPage />
          </div>
      );
  }

  // Check if user has basic ability to read posts to render the content area
  const canReadPosts = user && hasPermission('posts:read');
  const canCreatePosts = user && hasPermission('posts:create');
  const canManageUsers = user && hasPermission('users:manage');
  
  const getRoleBadgeColor = (role) => {
    switch(role) {
        case ROLES.ADMIN: return 'bg-red-600';
        case ROLES.EDITOR: return 'bg-blue-600';
        case ROLES.VIEWER: return 'bg-green-600';
        default: return 'bg-gray-500';
    }
  }

  return (
    <div className="p-6 md:p-10 bg-gray-50 min-h-screen font-inter">
      <h1 className="text-3xl font-extrabold text-indigo-800 mb-8 tracking-tight">
        Nimbus RBAC System Demo
      </h1>

      {postToEdit && (
          <EditPostModal 
              post={postToEdit} 
              onSave={handleUpdate} 
              onClose={closeEditModal} 
          />
      )}

      {/* Auth Status Panel (UI/UX enhancement: clear, colored status) */}
      <div className="bg-white p-5 rounded-xl shadow-lg border border-indigo-100 mb-8">
        <h2 className="text-xl font-semibold mb-3 text-indigo-700 flex items-center">
          <User className="w-5 h-5 mr-2" />
          Authentication & Role Status
        </h2>
        
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between">
            <p className="text-gray-700 flex items-center mb-3 md:mb-0">
              <span className='mr-2'>Logged in as:</span>
              <span className={`font-bold p-1.5 rounded-lg text-white ${getRoleBadgeColor(user.role)} shadow-md`}>
                  {user.name} ({user.role.toUpperCase()})
              </span>
              <span className="text-xs ml-4 text-gray-500 flex items-center">
                <Hash className='w-3 h-3 mr-1' /> ID: {user.id}
              </span>
            </p>
            <button
              onClick={logout}
              className="flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition duration-150 shadow-sm font-medium"
            >
              <LogOut className="w-5 h-5 mr-2" /> Logout
            </button>
          </div>
      </div>

      {/* Application Tabs (UI/UX enhancement: clear focus indicator) */}
      <div className="flex border-b border-gray-200 mb-8 bg-white rounded-t-xl shadow-md">
        <button
          onClick={() => setActiveTab('posts')}
          className={`px-8 py-3 transition duration-200 font-semibold text-lg flex items-center ${
            activeTab === 'posts' 
                ? 'text-indigo-700 border-b-4 border-indigo-700 bg-indigo-50' 
                : 'text-gray-600 hover:bg-gray-50'
          } rounded-tl-xl`}
          disabled={user.role === ROLES.PENDING}
        >
          <Eye className="w-5 h-5 mr-2" />
          Content Dashboard
        </button>
        {canManageUsers && (
          <button
            onClick={() => setActiveTab('admin')}
            className={`px-8 py-3 transition duration-200 font-semibold text-lg flex items-center ${
              activeTab === 'admin' 
                  ? 'text-indigo-700 border-b-4 border-indigo-700 bg-indigo-50' 
                  : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <LayoutDashboard className="w-5 h-5 mr-2" />
            Admin Panel
          </button>
        )}
      </div>


      {/* Main Content Area */}
      {error && (
        <div className="flex items-center p-4 mb-4 bg-red-100 text-red-700 border border-red-300 rounded-lg">
          <AlertCircle className="w-5 h-5 mr-2" />
          <span className="font-medium">{error}</span>
        </div>
      )}
      
      {user.role === ROLES.PENDING && (
          <div className="flex items-center p-8 bg-yellow-100 text-yellow-800 border-2 border-dashed border-yellow-400 rounded-xl">
            <ShieldAlert className="w-6 h-6 mr-3" />
            <span className="font-semibold">Account Pending Approval:</span> Your account is currently in the *{ROLES.PENDING.toUpperCase()}* role and cannot access the content dashboard. Please log in as *Alice (Admin)* and approve your account in the *Admin Panel*.
          </div>
      )}

      {activeTab === 'posts' && user.role !== ROLES.PENDING && (
        <>
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 p-4 bg-white rounded-xl shadow-md border">
            <h2 className="text-2xl font-semibold text-gray-800 flex items-center mb-3 md:mb-0">
              <Eye className="w-5 h-5 mr-2 text-indigo-600" />
              Content Stream
            </h2>
            <div className="flex space-x-3">
                {postCreationError && (
                    <div className="flex items-center text-red-600 text-sm">
                        <AlertCircle className="w-4 h-4 mr-1" /> {postCreationError.split(':')[0]}
                    </div>
                )}
                <button
                  onClick={handleCreatePost}
                  disabled={!canCreatePosts}
                  title={!canCreatePosts ? "Requires 'posts:create' permission (Admin or Editor)" : "Create a new post"}
                  className={`flex items-center px-4 py-2 text-sm font-medium rounded-lg transition duration-150 shadow-md ${
                    canCreatePosts
                      ? 'bg-green-600 text-white hover:bg-green-700'
                      : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  <PlusCircle className="w-5 h-5 mr-2" /> Create Post
                </button>

                <button
                  onClick={fetchPosts}
                  className="flex items-center px-4 py-2 text-sm font-medium rounded-lg bg-indigo-500 text-white hover:bg-indigo-600 transition duration-150 shadow-md"
                >
                  <RefreshCw className="w-4 h-4 mr-2" /> Refresh Data
                </button>
            </div>
          </div>

          {isLoading && <p className="text-indigo-600 p-4">Fetching and filtering posts...</p>}
          
          {canReadPosts && posts.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {posts.map(post => (
                <PostCard
                  key={post.id}
                  post={post}
                  onDelete={handleDelete}
                  onEdit={handleEdit}
                />
              ))}
            </div>
          )}

          {canReadPosts && posts.length === 0 && !isLoading && (
            <p className="text-gray-500 p-8 border-2 border-dashed border-gray-300 rounded-xl text-center">
              No content found. This typically means the *Data Scoping* query filter returned no results for your role.
            </p>
          )}
        </>
      )}
      
      {activeTab === 'admin' && <AdminPanel />}

      {/* Key Feature Summary */}
      <div className="mt-12 pt-6 border-t-2 border-indigo-200">
          <h3 className="text-xl font-bold text-indigo-700 mb-4">RBAC Implementation Summary</h3>
          <ul className="text-sm text-gray-600 space-y-2 list-disc pl-5">
              <li><span className="font-bold">Role & Permission Matrix:</span> All capabilities (posts:create, users:manage, etc.) are centrally defined and deny-by-default.</li>
              <li><span className="font-bold">API Enforcement (Server-Side Logic):</span> The PostService.updatePost and deletePost functions simulate backend middleware, throwing a 403 Forbidden error if a user (e.g., an Editor) tries to modify unauthorized content.</li>
              <li><span className="font-bold">Data Scoping (Row-Level Security):</span> The PostService.fetchPosts function filters the editable flags (isEditable, isDeletable) based on the user's role and *row-level ownership* (authorId === userId), simulating a filtered database query.</li>
              <li><span className="font-bold">UI Guarding (Frontend):</span> Components like the Admin Panel and the 'Create Post' button are hidden or disabled based on client-side hasPermission() checks.</li>
          </ul>
      </div>

    </div>
  );
};

// Top-level component to provide context
const App = () => (
  <AuthProvider>
    <AppContent />
  </AuthProvider>
);

export default App;