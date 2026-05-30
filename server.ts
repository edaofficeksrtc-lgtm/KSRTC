import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import { initializeApp } from 'firebase/app';
import { initializeFirestore, collection, doc, getDocs, setDoc, deleteDoc, writeBatch as firebaseWriteBatch, setLogLevel } from 'firebase/firestore';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // Prevent caching on all API routes
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    next();
  });

  // Load Firebase Configuration
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  let db: any;
  try {
    const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const firebaseApp = initializeApp(firebaseConfig);
    try {
      setLogLevel('error');
    } catch (e) {
      console.log('Could not set Firestore log level:', e);
    }
    db = initializeFirestore(firebaseApp, {
      experimentalForceLongPolling: true,
    }, firebaseConfig.firestoreDatabaseId);
    console.log('Firebase successfully initialized on server side.');
  } catch (error) {
    console.error('Failed to initialize Firebase on server:', error);
  }

  // API Routes
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', firebase: !!db, fallbackMode: isFallbackMode });
  });

  // Mock initial definitions for pre-seeding
  const circles: any[] = [];

  const unitPositions: Record<string, number> = {};

  function getDistance(unitA: string, unitB: string) {
    return 0;
  }

  const initialUnits: any[] = [];

  const initialEmployees: any[] = [];

  const initialCategories: any[] = [];

  const initialCategoryGroups: any[] = [];

  // Robust Local DB Fallback Setup
  const LOCAL_DB_PATH = path.join(process.cwd(), 'local_db_fallback.json');
  let localDb: Record<string, Record<string, any>> = {};
  let isFallbackMode = false;

  function atomicSaveLocalDb() {
    try {
      const tempPath = LOCAL_DB_PATH + '.tmp';
      fs.writeFileSync(tempPath, JSON.stringify(localDb, null, 2));
      fs.renameSync(tempPath, LOCAL_DB_PATH);
    } catch (err) {
      console.log('Failed to write local database fallback atomically:', err);
    }
  }


  try {
    if (fs.existsSync(LOCAL_DB_PATH)) {
      localDb = JSON.parse(fs.readFileSync(LOCAL_DB_PATH, 'utf8'));
      console.log('Successfully loaded local database fallback.');
    } else {
      console.log('No local database fallback file found. Initializing a new one.');
      localDb = {
        units: {},
        categories: {},
        categoryGroups: {},
        employees: {},
        history: {},
        unit_logins: {}
      };
      atomicSaveLocalDb();
    }
  } catch (err) {
    console.error('Failed to load local database fallback:', err);
    try { fs.copyFileSync(LOCAL_DB_PATH, LOCAL_DB_PATH + '.' + Date.now() + '.corrupt'); } catch(e) {}

    localDb = {
      units: {},
      categories: {},
      categoryGroups: {},
      employees: {},
      history: {},
      unit_logins: {}
    };
  }

  // Preseed default login in local database fallback if empty
  if (!localDb.unit_logins || Object.keys(localDb.unit_logins).length === 0) {
    localDb.unit_logins = {
      'admin_default': {
        id: 'admin_default',
        username: 'admin',
        password: 'admin123',
        role: 'admin',
        allowedUnits: ['*'],
        canEdit: true,
        canTransfer: true
      }
    };
  }

  // A resilient wrapper for writeBatch
  function safeWriteBatch(firestoreInstance: any) {
    const operations: Array<{ type: 'set' | 'delete', collectionName: string, docId: string, data?: any }> = [];

    const mockBatch = {
      set: (docRef: any, data: any) => {
        const pathParts = docRef?.path ? docRef.path.split('/') : [];
        const collectionName = pathParts[0] || docRef?.parent?.id || (docRef?._path?.segments?.[0]);
        const docId = pathParts[1] || docRef?.id || (docRef?._path?.segments?.[1]);

        if (collectionName && docId) {
          operations.push({ type: 'set', collectionName, docId, data });
          
          if (!localDb[collectionName]) {
            localDb[collectionName] = {};
          }
          localDb[collectionName][docId] = { ...data, id: docId };
        }
      },
      delete: (docRef: any) => {
        const pathParts = docRef?.path ? docRef.path.split('/') : [];
        const collectionName = pathParts[0] || docRef?.parent?.id || (docRef?._path?.segments?.[0]);
        const docId = pathParts[1] || docRef?.id || (docRef?._path?.segments?.[1]);

        if (collectionName && docId) {
          operations.push({ type: 'delete', collectionName, docId });

          if (localDb[collectionName] && localDb[collectionName][docId]) {
            delete localDb[collectionName][docId];
          }
        }
      },
      commit: async () => {
        try {
          atomicSaveLocalDb();
        } catch (fsErr) {
          console.log('Failed to write local database on batch commit:', fsErr);
        }

        if (isFallbackMode || !db) {
          return;
        }

        try {
          const realBatch = firebaseWriteBatch(db);
          for (const op of operations) {
            const docRef = doc(db, op.collectionName, op.docId);
            if (op.type === 'set') {
              realBatch.set(docRef, op.data);
            } else if (op.type === 'delete') {
              realBatch.delete(docRef);
            }
          }
          await realBatch.commit();
        } catch (err: any) {
          const errMsg = String(err.message || err);
          if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exceeded')) {
            console.log(`[FIREBASE CAP] Quota exceeded on batch commit. Switching server to self-healing local database fallback.`);
            isFallbackMode = true;
            return;
          }
          console.log('Error committing batch in Firestore, fall back to already-persisted local data:', err);
        }
      }
    };

    return mockBatch;
  }

  // Helper to construct express compatible writeBatch interface over safeWriteBatch
  function writeBatch(firestoreInstance: any) {
    return safeWriteBatch(firestoreInstance);
  }

  // Helper to fetch all records from a Firestore collection
  async function fetchCollection(collectionName: string): Promise<any[]> {
    if (isFallbackMode || !db) {
      const recordsMap = localDb[collectionName] || {};
      return Object.values(recordsMap);
    }
    try {
      const colRef = collection(db, collectionName);
      const snapshot = await getDocs(colRef);
      const fetched = snapshot.docs.map(docSnap => ({
        ...docSnap.data(),
        id: docSnap.id
      }));

      // Cache these to localDb in the background
      let changed = false;
      const fetchedIds = new Set<string>();
      if (!localDb[collectionName]) {
        localDb[collectionName] = {};
        changed = true;
      }
      for (const item of fetched) {
        if (item.id) {
          fetchedIds.add(item.id);
          const cached = localDb[collectionName][item.id];
          if (cached) {
            if (cached.isDeleted && !item.isDeleted) {
              console.log(`[SELF-HEALING] Restoring soft-deleted status on stale Firestore item: ${collectionName}/${item.id}`);
              item.isDeleted = true;
              setDoc(doc(db, collectionName, item.id), cached, { merge: true }).catch(err => {
                console.error(`[SELF-HEALING] Error syncing soft-deleted item ${item.id} back to Firestore:`, err);
              });
            }
            if (cached.isDeceased && !item.isDeceased) {
              console.log(`[SELF-HEALING] Restoring deceased status on stale Firestore item: ${collectionName}/${item.id}`);
              item.isDeceased = true;
              setDoc(doc(db, collectionName, item.id), cached, { merge: true }).catch(err => {
                console.error(`[SELF-HEALING] Error syncing deceased item ${item.id} back to Firestore:`, err);
              });
            }
          }
          if (!cached || JSON.stringify(cached) !== JSON.stringify(item)) {
            localDb[collectionName][item.id] = item;
            changed = true;
          }
        }
      }

      // Synchronize back any locally created/modified records that are missing from Firestore entirely
      for (const [localId, localItem] of Object.entries(localDb[collectionName])) {
        if (localItem && !fetchedIds.has(localId)) {
          fetched.push(localItem);
          console.log(`[SELF-HEALING] Synchronizing missing local record to Firestore: ${collectionName}/${localId}`);
          setDoc(doc(db, collectionName, localId), localItem).catch(err => {
            console.error(`[SELF-HEALING] Error syncing missing record ${localId} to Firestore:`, err);
          });
        }
      }
      if (changed) {
        atomicSaveLocalDb();
      }

      return fetched;
    } catch (err: any) {
      const errMsg = String(err.message || err);
      if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exceeded') || errMsg.toLowerCase().includes('free daily read')) {
        console.log(`[FIREBASE CAP] Quota exceeded on fetchCollection(${collectionName}). Switching server to self-healing local database fallback.`);
        isFallbackMode = true;
        const recordsMap = localDb[collectionName] || {};
        return Object.values(recordsMap);
      }
      console.log(`Error fetching collection ${collectionName} from Firestore, falling back to local storage:`, err);
      const recordsMap = localDb[collectionName] || {};
      return Object.values(recordsMap);
    }
  }

  // Helper to save/update a document in Firestore
  async function saveDoc(collectionName: string, docId: string, data: any): Promise<void> {
    if (!localDb[collectionName]) {
      localDb[collectionName] = {};
    }
    localDb[collectionName][docId] = { ...data, id: docId };
    try {
      atomicSaveLocalDb();
    } catch (fsErr) {
      console.log('Failed to write local database fallback:', fsErr);
    }

    if (isFallbackMode || !db) return;

    try {
      const docRef = doc(db, collectionName, docId);
      await setDoc(docRef, data, { merge: true });
    } catch (err: any) {
      const errMsg = String(err.message || err);
      if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exceeded')) {
        console.log(`[FIREBASE CAP] Quota exceeded on saveDoc(${collectionName}, ${docId}). Switching server to self-healing local database fallback.`);
        isFallbackMode = true;
        return;
      }
      console.log(`Error saving document ${docId} in ${collectionName}:`, err);
    }
  }

  // Helper to delete a document in Firestore
  async function deleteDocRef(collectionName: string, docId: string): Promise<void> {
    if (localDb[collectionName] && localDb[collectionName][docId]) {
      delete localDb[collectionName][docId];
      try {
        atomicSaveLocalDb();
      } catch (fsErr) {
        console.log('Failed to write local database fallback on delete:', fsErr);
      }
    }

    if (isFallbackMode || !db) return;

    try {
      const docRef = doc(db, collectionName, docId);
      await deleteDoc(docRef);
    } catch (err: any) {
      const errMsg = String(err.message || err);
      if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exceeded')) {
        console.log(`[FIREBASE CAP] Quota exceeded on deleteDocRef(${collectionName}, ${docId}). Switching server to self-healing local database fallback.`);
        isFallbackMode = true;
        return;
      }
      console.log(`Error deleting document ${docId} from ${collectionName}:`, err);
    }
  }

  // Sync / Preseed database
  async function checkAndPreseed() {
    if (!db) return;
    try {
      const unitsSnap = await getDocs(collection(db, 'units'));
      if (unitsSnap.empty) {
        console.log('Pre-seeding units in Firestore...');
        for (const u of initialUnits) {
          await setDoc(doc(db, 'units', u.id), u);
        }
      }

      const categoriesSnap = await getDocs(collection(db, 'categories'));
      if (categoriesSnap.empty) {
        console.log('Pre-seeding categories in Firestore...');
        for (const cat of initialCategories) {
          await setDoc(doc(db, 'categories', cat.id), cat);
        }
      }

      const groupsSnap = await getDocs(collection(db, 'categoryGroups'));
      if (groupsSnap.empty) {
        console.log('Pre-seeding categoryGroups in Firestore...');
        for (const grp of initialCategoryGroups) {
          await setDoc(doc(db, 'categoryGroups', grp.id), grp);
        }
      }

      const empSnap = await getDocs(collection(db, 'employees'));
      if (empSnap.empty) {
        console.log('Pre-seeding employees in Firestore...');
        for (const emp of initialEmployees) {
          await setDoc(doc(db, 'employees', emp.id), emp);
        }
      }

      const histSnap = await getDocs(collection(db, 'history'));
      if (histSnap.empty) {
        console.log('Pre-seeding historyEvents in Firestore...');
        await addHistory({
          employeeId: 'SYSTEM',
          penNumber: 'SYSTEM',
          eventType: 'Database Initialized',
          remarks: 'System initialized in blank state'
        });
      }

      const loginsSnap = await getDocs(collection(db, 'unit_logins'));
      if (loginsSnap.empty) {
        console.log('Pre-seeding default admin login in Firestore...');
        const defaultAdmin = {
          id: 'admin_default',
          username: 'admin',
          password: 'admin123',
          role: 'admin',
          allowedUnits: ['*'],
          canEdit: true,
          canTransfer: true
        };
        await setDoc(doc(db, 'unit_logins', defaultAdmin.id), defaultAdmin);
      }
    } catch (e: any) {
      const errMsg = String(e.message || e);
      if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exceeded')) {
        console.log('[FIREBASE CAP] Pre-seeding caught quota limit. Server is operating seamlessly via self-healing local database fallback.');
        isFallbackMode = true;
      } else {
        console.log('Error checking and pre-seeding database from Firestore:', e);
      }
    }
  }

  // Pre-seed Firestore Database
  await checkAndPreseed();

  // ONE-TIME WIPE (Executed)
  /*
  const forceClear = async () => {
    const collections = ['employees', 'categories', 'categoryGroups', 'history', 'units'];
    for (const col of collections) {
      const docs = await fetchCollection(col);
      for (const d of docs) {
        await deleteDocRef(col, d.id);
      }
    }
    console.log('Force cleared existing mock data for blank start.');
  };
  await forceClear();
  */

  async function addHistory(event: any) {
    const id = `H${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newEvent = {
      id,
      timestamp: Date.now(),
      createdAt: new Date().toISOString(),
      ...event
    };
    await saveDoc('history', id, newEvent);
  }

  // HELPER TO CHECK USER PERMISSIONS SECURELY
  async function checkPermission(req: express.Request, action: 'edit' | 'transfer', unitToCheck?: string): Promise<{ allowed: boolean; user?: any; error?: string }> {
    const userId = req.headers['x-user-id'] as string;
    const username = req.headers['x-user-username'] as string;
    
    const logins = await fetchCollection('unit_logins');
    if (logins.length === 0) {
      return { allowed: true };
    }
    
    if (!userId || !username) {
      return { allowed: false, error: "Authentication is required to perform this action. Please log in." };
    }
    
    const user = logins.find(u => u && u.id === userId && (u.username || '').replace(/\s+/g, '').toLowerCase() === (username || '').replace(/\s+/g, '').toLowerCase());
    if (!user) {
      return { allowed: false, error: "Your session is invalid or expired. Please log in again." };
    }
    
    if (user.role === 'admin') {
      return { allowed: true, user };
    }
    
    if (action === 'edit') {
      if (!user.canEdit) {
        return { allowed: false, error: "Edit permission is currently locked for your account by the administrator." };
      }
      if (unitToCheck) {
        const allowedUnits = Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
        const hasAccess = allowedUnits.includes('*') || allowedUnits.includes(unitToCheck);
        if (!hasAccess) {
          return { allowed: false, error: `You do not have permission to modify records for unit "${unitToCheck}".` };
        }
      }
      return { allowed: true, user };
    }
    
    if (action === 'transfer') {
      if (!user.canTransfer) {
        return { allowed: false, error: "Transfer permission is currently locked for your account by the administrator." };
      }
      if (unitToCheck) {
        const allowedUnits = Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
        const hasAccess = allowedUnits.includes('*') || allowedUnits.includes(unitToCheck);
        if (!hasAccess) {
          return { allowed: false, error: `You do not have transfer permission for employees assigned to unit "${unitToCheck}".` };
        }
      }
      return { allowed: true, user };
    }
    
    return { allowed: false, error: "Action is unrecognized or unsupported." };
  }

  // HELPER TO GET CURRENT USER SECURELY
  async function getCurrentUser(req: express.Request): Promise<any | null> {
    const userId = req.headers['x-user-id'] as string;
    const username = req.headers['x-user-username'] as string;
    if (!userId || !username) return null;
    try {
      const logins = await fetchCollection('unit_logins');
      return logins.find(u => u && u.id === userId && (u.username || '').replace(/\s+/g, '').toLowerCase() === (username || '').replace(/\s+/g, '').toLowerCase()) || null;
    } catch {
      return null;
    }
  }

  // AUTHENTICATION AND LOGIN MANAGEMENT ENDPOINTS
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) {
        return res.status(400).json({ error: "Username and password are required" });
      }
      
      const logins = await fetchCollection('unit_logins');
      
      if (logins.length === 0) {
        const defaultAdmin = {
          id: 'admin_default',
          username: 'admin',
          password: 'admin123',
          role: 'admin',
          allowedUnits: ['*'],
          canEdit: true,
          canTransfer: true
        };
        await saveDoc('unit_logins', defaultAdmin.id, defaultAdmin);
        logins.push(defaultAdmin);
      }
      
      // Compare after stripping all spaces and case-insensitively for ultimate resilience
      const cleanInput = username.replace(/\s+/g, '').toLowerCase();
      const user = logins.find(u => u && (u.username || '').replace(/\s+/g, '').toLowerCase() === cleanInput && u.password === password);
      
      if (!user) {
        return res.status(401).json({ error: "Invalid username or password" });
      }
      
      res.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          allowedUnits: user.allowedUnits || [],
          canEdit: user.canEdit !== false,
          canTransfer: user.canTransfer !== false
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/logins', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can view logins." });
      }
      const list = await fetchCollection('unit_logins');
      res.json(list);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/logins', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can manage logins." });
      }
      
      const { id, username, password, role, allowedUnits, canEdit, canTransfer } = req.body;
      if (!username || !password) {
        return res.status(400).json({ error: "Username and password are required" });
      }
      
      const cleanUsername = username.replace(/\s+/g, '');
      if (!cleanUsername) {
        return res.status(400).json({ error: "Username cannot be empty or consist only of spaces" });
      }

      const list = await fetchCollection('unit_logins');
      const targetId = id || `U${Date.now()}`;
      
      const duplicate = list.some(u => u.id !== targetId && u.username.toLowerCase().trim() === cleanUsername.toLowerCase().trim());
      if (duplicate) {
        return res.status(400).json({ error: `A login with username "${cleanUsername}" already exists.` });
      }
      
      // Auto-correct casing and leading/trailing spaces against the actual units in DB to prevent permission lockouts
      const dbUnits = await fetchCollection('units');
      const normalizedAllowedUnits = (allowedUnits || []).map((name: string) => {
        const matched = dbUnits.find(du => du.name.toLowerCase().trim() === name.toLowerCase().trim());
        return matched ? matched.name : name;
      });
      
      const newLogin = {
        id: targetId,
        username: cleanUsername,
        password,
        role: role || 'unit',
        allowedUnits: role === 'admin' ? ['*'] : normalizedAllowedUnits,
        canEdit: canEdit !== false,
        canTransfer: canTransfer !== false
      };
      
      await saveDoc('unit_logins', targetId, newLogin);
      res.json({ success: true, login: newLogin });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/logins/bulk', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can import logins." });
      }
      
      const { bulkList } = req.body;
      if (!Array.isArray(bulkList)) {
        return res.status(400).json({ error: "Invalid dynamic format" });
      }
      
      const logins = await fetchCollection('unit_logins');
      const existingUsernames = new Set(logins.map(u => u.username.toLowerCase().trim()));
      let addedCount = 0;
      
      const dbUnits = await fetchCollection('units');
      
      for (const item of bulkList) {
        const rawUsername = item.username || "";
        const cleanUsername = rawUsername.replace(/\s+/g, '');
        if (!cleanUsername || !item.password) continue;
        
        if (existingUsernames.has(cleanUsername.toLowerCase().trim())) {
          continue;
        }
        
        existingUsernames.add(cleanUsername.toLowerCase().trim());
        const id = `U${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        
        let allowedUnits = item.allowedUnits || [];
        if (typeof allowedUnits === 'string') {
          allowedUnits = allowedUnits.split(/[;,/|]/).map((s: string) => s.trim()).filter(Boolean);
        }
        
        // Auto-correct casing and spaces for ultimate tolerance
        const normalizedAllowedUnits = allowedUnits.map((name: string) => {
          const matched = dbUnits.find(du => du.name.toLowerCase().trim() === name.toLowerCase().trim());
          return matched ? matched.name : name;
        });
        
        const newLogin = {
          id,
          username: cleanUsername,
          password: item.password,
          role: item.role || 'unit',
          allowedUnits: normalizedAllowedUnits,
          canEdit: item.canEdit !== false && item.canEdit !== 'false',
          canTransfer: item.canTransfer !== false && item.canTransfer !== 'false'
        };
        
        await saveDoc('unit_logins', id, newLogin);
        addedCount++;
      }
      
      res.json({ success: true, addedCount });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/logins/:id', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can delete logins." });
      }
      
      const { id } = req.params;
      if (id === 'admin_default') {
        return res.status(400).json({ error: "The default system admin account cannot be deleted to prevent permanent lockout." });
      }
      
      await deleteDocRef('unit_logins', id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/logins/:id', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can update logins." });
      }
      
      const { id } = req.params;
      const { username, password, role, allowedUnits, canEdit, canTransfer } = req.body;
      
      const list = await fetchCollection('unit_logins');
      const existing = list.find(u => u.id === id);
      if (!existing) {
        return res.status(404).json({ error: "Login credential not found" });
      }

      let cleanUsername = existing.username;
      if (username) {
        cleanUsername = username.replace(/\s+/g, '');
        if (!cleanUsername) {
          return res.status(400).json({ error: "Username cannot be empty or consist only of spaces" });
        }
        const duplicate = list.some(u => u.id !== id && u.username.toLowerCase().trim() === cleanUsername.toLowerCase().trim());
        if (duplicate) {
          return res.status(400).json({ error: `A login with username "${cleanUsername}" already exists.` });
        }
      }

      let finalAllowedUnits = existing.allowedUnits;
      if (allowedUnits !== undefined) {
        const dbUnits = await fetchCollection('units');
        finalAllowedUnits = (allowedUnits || []).map((name: string) => {
          const matched = dbUnits.find(du => du.name.toLowerCase().trim() === name.toLowerCase().trim());
          return matched ? matched.name : name;
        });
      }

      const updatedLogin = {
        ...existing,
        username: cleanUsername,
        password: password !== undefined ? password : existing.password,
        role: role !== undefined ? role : existing.role,
        allowedUnits: role === 'admin' ? ['*'] : (allowedUnits !== undefined ? finalAllowedUnits : existing.allowedUnits),
        canEdit: canEdit !== undefined ? (canEdit === true || canEdit === 'true') : existing.canEdit,
        canTransfer: canTransfer !== undefined ? (canTransfer === true || canTransfer === 'true') : existing.canTransfer
      };

      await saveDoc('unit_logins', id, updatedLogin);
      res.json({ success: true, login: updatedLogin });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ENDPOINTS

  app.get('/api/history', async (req, res) => {
    try {
      let list = await fetchCollection('history');
      const user = await getCurrentUser(req);
      const allowedUnits = user && Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
      if (user && user.role !== 'admin' && !allowedUnits.includes('*')) {
        const lowerAllowed = allowedUnits.filter(Boolean).map((name: any) => String(name).toLowerCase().trim());
        list = list.filter(item => {
          if (!item) return false;
          const oldMatch = item.oldUnit && lowerAllowed.includes(String(item.oldUnit).toLowerCase().trim());
          const newMatch = item.newUnit && lowerAllowed.includes(String(item.newUnit).toLowerCase().trim());
          return oldMatch || newMatch;
        });
      }
      list.sort((a, b) => {
        const dateA = a && a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const dateB = b && b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return (isNaN(dateB) ? 0 : dateB) - (isNaN(dateA) ? 0 : dateA);
      });
      res.json(list);
    } catch (err: any) {
      console.error("Error in GET /api/history:", err);
      res.status(500).json({ error: err.message || "Failed to load history" });
    }
  });

  app.get('/api/circles', (req, res) => {
    res.json(circles);
  });

  app.get('/api/units', async (req, res) => {
    try {
      let list = await fetchCollection('units');
      if (req.query.all === 'true') {
        return res.json(list);
      }
      const user = await getCurrentUser(req);
      const allowedUnits = user && Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
      if (user && user.role !== 'admin' && !allowedUnits.includes('*')) {
        const lowerAllowed = allowedUnits.filter(Boolean).map((name: any) => String(name).toLowerCase().trim());
        list = list.filter(u => u && u.name && lowerAllowed.includes(String(u.name).toLowerCase().trim()));
      }
      res.json(list);
    } catch (err: any) {
      console.error("Error in GET /api/units:", err);
      res.status(500).json({ error: err.message || "Failed to load units" });
    }
  });

  app.post('/api/units', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can manage units." });
      }
      
      const { name, district, type, associatedDepot } = req.body;
      if (!name) {
        return res.status(400).json({ error: "Unit Name is required." });
      }
      
      const list = await fetchCollection('units');
      const duplicate = list.some(u => u.name.toLowerCase().trim() === name.toLowerCase().trim());
      if (duplicate) {
        return res.status(400).json({ error: `Unit "${name}" already exists.` });
      }
      
      const id = `U_${Date.now()}`;
      const newUnit = {
        id,
        name: name.trim(),
        district: district || 'Thiruvananthapuram',
        type: type || 'depot',
        associatedDepot: associatedDepot || '',
        sanctionedStrength: {},
        isSpecialUnit: false
      };
      
      await saveDoc('units', id, newUnit);
      res.json({ success: true, unit: newUnit });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/units/:id', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can manage units." });
      }
      
      const { id } = req.params;
      const { district, type, associatedDepot, sanctionedStrength } = req.body;
      
      const list = await fetchCollection('units');
      const existing = list.find(u => u.id === id);
      if (!existing) {
        return res.status(404).json({ error: "Unit not found" });
      }
      
      const updatedUnit = {
        ...existing,
        district: district !== undefined ? district : existing.district,
        type: type !== undefined ? type : existing.type,
        associatedDepot: associatedDepot !== undefined ? associatedDepot : (existing.associatedDepot || ''),
        sanctionedStrength: sanctionedStrength !== undefined ? sanctionedStrength : existing.sanctionedStrength
      };
      
      await saveDoc('units', id, updatedUnit);
      res.json({ success: true, unit: updatedUnit });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/categories', async (req, res) => {
    try {
      const categoriesList = await fetchCollection('categories');
      const groupsList = await fetchCollection('categoryGroups');
      res.json({ categories: categoriesList || [], groups: groupsList || [] });
    } catch (err: any) {
      console.error("Error in GET /api/categories:", err);
      res.status(500).json({ error: err.message || "Failed to load categories" });
    }
  });

  app.post('/api/categories', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators are allowed to manage categories." });
    }
    const newCategory = { id: `C${Date.now()}`, ...req.body, isActive: true };
    await saveDoc('categories', newCategory.id, newCategory);
    res.json({ success: true, category: newCategory });
  });

  app.post('/api/admin/clear-all', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators can perform this action." });
    }
    try {
      const collections = ['employees', 'categories', 'categoryGroups', 'history', 'units'];
      for (const col of collections) {
        const docs = await fetchCollection(col);
        for (const d of docs) {
          await deleteDocRef(col, d.id);
        }
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/backup-db', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators can perform this action." });
    }
    try {
      res.json({
        success: true,
        fallbackMode: isFallbackMode,
        timestamp: new Date().toISOString(),
        database: localDb
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/restore-db', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators can perform this action." });
    }
    try {
      const { database } = req.body;
      if (!database || typeof database !== 'object') {
        return res.status(400).json({ error: "Invalid database backup payload format." });
      }

      for (const key of Object.keys(database)) {
        if (typeof database[key] === 'object' && database[key] !== null) {
          localDb[key] = database[key];
        }
      }

      atomicSaveLocalDb();

      // Attempt background restoration of records to Firestore if not in fallback mode
      if (!isFallbackMode && db) {
        try {
          for (const collectionName of Object.keys(database)) {
            // Guard against system files or invalid formats
            if (['units', 'categories', 'categoryGroups', 'employees', 'history', 'unit_logins'].includes(collectionName)) {
              const collectionData = database[collectionName];
              if (typeof collectionData === 'object' && collectionData !== null) {
                for (const [docId, item] of Object.entries(collectionData)) {
                  const cleanItem = { ...(item as any) };
                  delete cleanItem.id;
                  await setDoc(doc(db, collectionName, docId), cleanItem, { merge: true });
                }
              }
            }
          }
        } catch (fErr) {
          console.log('Intermittent issue syncing some restored records to Cloud Firestore:', fErr);
        }
      }

      res.json({ success: true, message: "Database restored successfully." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/categories/:id', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators are allowed to manage categories." });
    }
    const { id } = req.params;
    const categoriesList = await fetchCollection('categories');
    const index = categoriesList.findIndex(c => c.id === id);
    if (index === -1) return res.status(404).json({ error: "Category not found" });
    
    const updatedCategory = { ...categoriesList[index], ...req.body };
    await saveDoc('categories', id, updatedCategory);

    if (req.body.name && req.body.name !== categoriesList[index].name) {
      const emps = await fetchCollection('employees');
      for (const emp of emps) {
        if (emp.category === categoriesList[index].name) {
          emp.category = req.body.name;
          await saveDoc('employees', emp.id, emp);
        }
      }
    }
    res.json({ success: true, category: updatedCategory });
  });

  app.delete('/api/categories/:id', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators are allowed to manage categories." });
    }
    const { id } = req.params;
    const categoriesList = await fetchCollection('categories');
    const index = categoriesList.findIndex(c => c.id === id);
    if (index > -1) {
      const emps = await fetchCollection('employees');
      const inUse = emps.some(e => e.category === categoriesList[index].name);
      if (inUse) {
         categoriesList[index].isActive = false;
         await saveDoc('categories', id, categoriesList[index]);
      } else {
         await deleteDocRef('categories', id);
      }
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Not found" });
    }
  });

  app.post('/api/categories/merge', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators are allowed to manage categories." });
    }
    const { sourceIds, targetId } = req.body;
    const categoriesList = await fetchCollection('categories');
    const target = categoriesList.find(c => c.id === targetId);
    if (!target) return res.status(404).json({ error: "Target category not found" });
    
    const emps = await fetchCollection('employees');
    for (const sId of sourceIds) {
       const source = categoriesList.find(c => c.id === sId);
       if (source) {
          for (const emp of emps) {
             if (emp.category === source.name) {
                emp.category = target.name;
                await saveDoc('employees', emp.id, emp);
             }
          }
          source.isActive = false;
          await saveDoc('categories', sId, source);
       }
    }
    res.json({ success: true });
  });

  app.post('/api/category-groups', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators are allowed to manage categories." });
    }
    const newGroup = { id: `CG${Date.now()}`, ...req.body };
    await saveDoc('categoryGroups', newGroup.id, newGroup);
    res.json({ success: true, group: newGroup });
  });

  app.put('/api/category-groups/:id', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators are allowed to manage categories." });
    }
    const { id } = req.params;
    const groups = await fetchCollection('categoryGroups');
    const index = groups.findIndex(g => g.id === id);
    if (index > -1) {
       const updatedGroup = { ...groups[index], ...req.body };
       await saveDoc('categoryGroups', id, updatedGroup);
       res.json({ success: true, group: updatedGroup });
    } else {
       res.status(404).json({ error: "Not found" });
    }
  });

  app.delete('/api/category-groups/:id', async (req, res) => {
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
      return res.status(403).json({ error: "Access denied. Only administrators are allowed to manage categories." });
    }
    const { id } = req.params;
    const groups = await fetchCollection('categoryGroups');
    const index = groups.findIndex(g => g.id === id);
    if (index > -1) {
       const groupName = groups[index].name;
       const categoriesList = await fetchCollection('categories');
       for (const c of categoriesList) {
         if (c.group === groupName) {
           c.group = '';
           await saveDoc('categories', c.id, c);
         }
       }
       await deleteDocRef('categoryGroups', id);
       res.json({ success: true });
    } else {
       res.status(404).json({ error: "Not found" });
    }
  });

  app.post('/api/units/bulk-strength', async (req, res) => {
    const { updates } = req.body;
    if (!Array.isArray(updates)) {
      return res.status(400).json({ error: "Invalid data format" });
    }
    
    const authCheck = await checkPermission(req, 'edit');
    if (!authCheck.allowed) {
      return res.status(403).json({ error: authCheck.error });
    }
    
    // For unit users, check if they can edit each unit in the list
    if (authCheck.user?.role !== 'admin') {
      const logins = await fetchCollection('unit_logins');
      const userId = req.headers['x-user-id'] as string;
      const username = req.headers['x-user-username'] as string;
      const user = logins.find(u => u && u.id === userId && (u.username || '').toLowerCase() === (username || '').toLowerCase());
      if (user) {
        if (!user.canEdit) {
          return res.status(403).json({ error: "Your edit options are currently locked by the administrator." });
        }
        const allowedUnits = Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
        for (const update of updates) {
          const { unitName } = update;
          const allowed = allowedUnits.includes('*') || allowedUnits.includes(unitName);
          if (!allowed) {
            return res.status(403).json({ error: `You do not have permission to edit the strength configuration for unit "${unitName}".` });
          }
        }
      }
    }

    const unitsList = await fetchCollection('units');
    const categoriesList = await fetchCollection('categories');
    let updatedCount = 0;
    
    for (const update of updates) {
      const { unitName, category, strength, badaliStrength } = update;
      
      const unit = unitsList.find(u => (u.name || '').toLowerCase().trim() === (unitName || '').toLowerCase().trim());
      const catObj = categoriesList.find(c => (c.name || '').toLowerCase().trim() === (category || '').toLowerCase().trim());
      const exactCategoryName = catObj ? catObj.name : category;

      if (unit && exactCategoryName) {
        if (!unit.sanctionedStrength) {
          unit.sanctionedStrength = {};
        }
        if (!unit.sanctionedBadaliStrength) {
          unit.sanctionedBadaliStrength = {};
        }
        
        unit.sanctionedStrength[exactCategoryName] = Number(strength) || 0;
        if (badaliStrength !== undefined) {
           unit.sanctionedBadaliStrength[exactCategoryName] = Number(badaliStrength) || 0;
        }
        await saveDoc('units', unit.id, unit);
        updatedCount++;
      }
    }
    res.json({ success: true, updatedCount });
  });

  app.post('/api/employees', async (req, res) => {
    try {
      const { penNumber, name, dob, category, currentUnit, homeUnit, monthsInCurrentUnit, dateOfEntry, timeOfEntry, workingAs, leaveReason, leaveMonths, lightDutyAs, dateOfEntryInService, suspensionReason, deputationTo, trainingType, workArrangementUnit, workArrangementFromDate, workArrangementToDate, workArrangementReason, workArrangementOrderNo, isDeceased, isBadali } = req.body;
      
      const authHeaderCheck = await checkPermission(req, 'edit', currentUnit || '');
      if (!authHeaderCheck.allowed) {
        return res.status(403).json({ error: authHeaderCheck.error });
      }

      const formattedPen = (penNumber || '').replace(/\s+/g, '');
      if (!formattedPen) {
        return res.status(400).json({ error: "PEN number is required" });
      }

      const emps = await fetchCollection('employees');
      const duplicateExists = emps.some(e => !e.isDeleted && e.penNumber && e.penNumber.replace(/\s+/g, '').toLowerCase() === formattedPen.toLowerCase());
      if (duplicateExists) {
        return res.status(400).json({ error: `An employee with PEN number "${formattedPen}" already exists.` });
      }

      let computedMonths = Number(monthsInCurrentUnit) || 0;
      if (dateOfEntry) {
        const entry = new Date(dateOfEntry);
        const now = new Date();
        if (!isNaN(entry.getTime())) {
          computedMonths = (now.getFullYear() - entry.getFullYear()) * 12 + now.getMonth() - entry.getMonth();
          if (computedMonths < 0) computedMonths = 0;
        }
      }
      const newEmpId = `E${Date.now()}`;
      const newEmp = {
        id: newEmpId,
        penNumber: formattedPen,
        name: name || '',
        dob: dob || '',
        category: category || '',
        currentUnit: currentUnit || '',
        homeUnit: homeUnit || '',
        monthsInCurrentUnit: computedMonths,
        workingAs: workingAs || '',
        leaveReason: leaveReason || '',
        leaveMonths: Number(leaveMonths) || 0,
        lightDutyAs: lightDutyAs || '',
        dateOfEntryInService: dateOfEntryInService || dateOfEntry || '',
        dateOfEntry: dateOfEntry || '',
        isDeleted: false,
        isDeceased: isDeceased || false,
        isBadali: isBadali || false,
        suspensionReason: suspensionReason || '',
        deputationTo: deputationTo || '',
        trainingType: trainingType || '',
        workArrangementUnit: workArrangementUnit || '',
        workArrangementFromDate: workArrangementFromDate || '',
        workArrangementToDate: workArrangementToDate || '',
        workArrangementReason: workArrangementReason || '',
        workArrangementOrderNo: workArrangementOrderNo || '',
        distanceToHome: getDistance(currentUnit, homeUnit)
      };
      await saveDoc('employees', newEmpId, newEmp);
      await addHistory({ employeeId: newEmpId, penNumber: newEmp.penNumber, eventType: 'Employee Created', newUnit: newEmp.currentUnit, newCategory: newEmp.category });
      res.json({ success: true, employee: newEmp });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Failed to create employee" });
    }
  });

  app.put('/api/employees/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const emps = await fetchCollection('employees');
      const index = emps.findIndex(e => e.id === id);
      if (index === -1) {
        return res.status(404).json({ error: "Employee not found" });
      }
      const oldEmp = emps[index];

      // Security check: must have edit permission for existing unit
      const originalUnit = oldEmp.currentUnit || '';
      const oldCheck = await checkPermission(req, 'edit', originalUnit);
      if (!oldCheck.allowed) {
        return res.status(403).json({ error: oldCheck.error });
      }

      const { penNumber, name, dob, category, currentUnit, homeUnit, monthsInCurrentUnit, dateOfEntry, workingAs, leaveReason, leaveMonths, lightDutyAs, dateOfEntryInService, suspensionReason, deputationTo, trainingType, workArrangementUnit, workArrangementFromDate, workArrangementToDate, workArrangementReason, workArrangementOrderNo, isDeceased, isBadali } = req.body;
      
      // If unit is being modified, must have transfer permissions as well, and only administrator can override directly
      if (currentUnit !== undefined && currentUnit !== originalUnit) {
        const transferCheck = await checkPermission(req, 'transfer', originalUnit);
        if (!transferCheck.allowed) {
          return res.status(403).json({ error: `Transfer Locked: ${transferCheck.error}` });
        }
        if (transferCheck.user && transferCheck.user.role !== 'admin') {
          return res.status(403).json({ error: "Direct depot changes are disabled for unit users. Please perform transfers via the dedicated 'Transfer' tool on the Process Transfers page (which triggers the pending verification workflow)." });
        }
      }
      
      let formattedPen = oldEmp.penNumber;
      if (penNumber !== undefined) {
        formattedPen = penNumber.replace(/\s+/g, '');
        if (!formattedPen) {
          return res.status(400).json({ error: "PEN number cannot be empty or just spaces" });
        }
        const duplicateExists = emps.some(e => !e.isDeleted && e.id !== id && e.penNumber && e.penNumber.replace(/\s+/g, '').toLowerCase() === formattedPen.toLowerCase());
        if (duplicateExists) {
          return res.status(400).json({ error: `An employee with PEN number "${formattedPen}" already exists.` });
        }
      }

      let computedMonths = Number(monthsInCurrentUnit) || 0;
      if (dateOfEntry) {
        const entry = new Date(dateOfEntry);
        const now = new Date();
        if (!isNaN(entry.getTime())) {
          computedMonths = (now.getFullYear() - entry.getFullYear()) * 12 + now.getMonth() - entry.getMonth();
          if (computedMonths < 0) computedMonths = 0;
        }
      }
      
      const updatedEmp = {
        ...emps[index],
        penNumber: formattedPen,
        name: name !== undefined ? name : emps[index].name,
        dob: dob !== undefined ? dob : emps[index].dob,
        category: category !== undefined ? category : emps[index].category,
        currentUnit: currentUnit !== undefined ? currentUnit : emps[index].currentUnit,
        homeUnit: homeUnit !== undefined ? homeUnit : emps[index].homeUnit,
        monthsInCurrentUnit: dateOfEntry ? computedMonths : (monthsInCurrentUnit !== undefined ? Number(monthsInCurrentUnit) : emps[index].monthsInCurrentUnit),
        workingAs: workingAs !== undefined ? workingAs : emps[index].workingAs,
        leaveReason: leaveReason !== undefined ? leaveReason : emps[index].leaveReason,
        leaveMonths: leaveMonths !== undefined ? Number(leaveMonths) : emps[index].leaveMonths,
        lightDutyAs: lightDutyAs !== undefined ? lightDutyAs : emps[index].lightDutyAs,
        dateOfEntryInService: dateOfEntryInService !== undefined ? dateOfEntryInService : emps[index].dateOfEntryInService,
        dateOfEntry: dateOfEntry !== undefined ? dateOfEntry : emps[index].dateOfEntry,
        suspensionReason: suspensionReason !== undefined ? suspensionReason : emps[index].suspensionReason,
        deputationTo: deputationTo !== undefined ? deputationTo : emps[index].deputationTo,
        trainingType: trainingType !== undefined ? trainingType : emps[index].trainingType,
        workArrangementUnit: workArrangementUnit !== undefined ? workArrangementUnit : emps[index].workArrangementUnit,
        workArrangementFromDate: workArrangementFromDate !== undefined ? workArrangementFromDate : emps[index].workArrangementFromDate,
        workArrangementToDate: workArrangementToDate !== undefined ? workArrangementToDate : emps[index].workArrangementToDate,
        workArrangementReason: workArrangementReason !== undefined ? workArrangementReason : emps[index].workArrangementReason,
        workArrangementOrderNo: workArrangementOrderNo !== undefined ? workArrangementOrderNo : emps[index].workArrangementOrderNo,
        isDeceased: isDeceased !== undefined ? isDeceased : emps[index].isDeceased,
        isBadali: isBadali !== undefined ? isBadali : emps[index].isBadali,
        distanceToHome: getDistance(currentUnit || emps[index].currentUnit, homeUnit || emps[index].homeUnit)
      };
      
      await saveDoc('employees', id, updatedEmp);
      
      let eventType = 'Edited Employee Details';
      if (oldEmp.currentUnit !== updatedEmp.currentUnit) {
         eventType = 'Administrative Transfer';
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType, oldUnit: oldEmp.currentUnit, newUnit: updatedEmp.currentUnit, remarks: 'Unit changed via Edit' });
      }
      if (!!oldEmp.isBadali !== !!updatedEmp.isBadali) {
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: updatedEmp.isBadali ? 'Badali Status Added' : 'Badali Status Removed', remarks: `Employee is now marked as ${updatedEmp.isBadali ? 'Badali' : 'Permanent'}` });
      }
      if (oldEmp.category !== updatedEmp.category) {
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: 'Change of Category', oldCategory: oldEmp.category, newCategory: updatedEmp.category });
      }
      if (oldEmp.workingAs !== updatedEmp.workingAs && updatedEmp.workingAs) {
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: 'Other Duty Assignment', remarks: `Assigned as ${updatedEmp.workingAs}` });
      }
      if (oldEmp.lightDutyAs !== updatedEmp.lightDutyAs && updatedEmp.lightDutyAs) {
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: 'Light Duty Assignment', remarks: `Assigned as ${updatedEmp.lightDutyAs}` });
      }
      if (!oldEmp.leaveReason && updatedEmp.leaveReason) {
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: 'Leave Started', remarks: `Reason: ${updatedEmp.leaveReason}` });
      }
      if (oldEmp.leaveReason && !updatedEmp.leaveReason) {
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: 'Leave Ended', remarks: `Returned from ${oldEmp.leaveReason}` });
      }
      if (oldEmp.homeUnit !== updatedEmp.homeUnit) {
         await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: 'Home Unit Change', oldUnit: oldEmp.homeUnit, newUnit: updatedEmp.homeUnit, remarks: 'Home Unit changed' });
      }

      await addHistory({ employeeId: updatedEmp.id, penNumber: updatedEmp.penNumber, eventType: 'Edited Employee Details', remarks: 'General Details Updated' });
      
      res.json({ success: true, employee: updatedEmp });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Failed to update employee" });
    }
  });

  app.post('/api/employees/bulk', async (req, res) => {
    console.log('Received bulk upload request');
    try {
      const { employees: bulkList } = req.body;
      if (!Array.isArray(bulkList)) {
         console.log('Bulk upload: Invalid data format');
         return res.status(400).json({ error: "Invalid data format" });
      }
      
      const authSumCheck = await checkPermission(req, 'edit');
      if (!authSumCheck.allowed) {
        console.log('Bulk upload: Authorization failed');
        return res.status(403).json({ error: authSumCheck.error });
      }
      
      const emps = await fetchCollection('employees');
      
      const logins = await fetchCollection('unit_logins');
      const userId = req.headers['x-user-id'] as string;
      const username = req.headers['x-user-username'] as string;
      const user = logins.find(u => u && u.id === userId && (u.username || '').toLowerCase() === (username || '').toLowerCase());
      
      if (user && user.role !== 'admin') {
        const allowedUnits = Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
        for (const e of bulkList) {
          const targetUnit = e.currentUnit || '';
          const allowed = allowedUnits.includes('*') || allowedUnits.includes(targetUnit);
          if (!allowed) {
            console.log(`Bulk upload: Unauthorized for unit ${targetUnit}`);
            return res.status(403).json({ error: `You do not have permission to bulk upload employees to unit "${targetUnit}".` });
          }
        }
      }

      console.log(`Bulk upload: Processing ${bulkList.length} employees`);
      const existingPens = new Set(emps.filter(e => !e.isDeleted).map(e => e.penNumber?.replace(/\s+/g, '').toLowerCase()));
      
      let batch = safeWriteBatch(db);
      let batchOpsCount = 0;
      let batchCount = 0;
      const addedEmployees = [];

      for (const emp of bulkList) {
        const formattedPen = (emp.penNumber || '').replace(/\s+/g, '');
        if (!formattedPen) continue;
        if (existingPens.has(formattedPen.toLowerCase())) {
          console.log(`Skipping duplicate PEN in bulk upload: ${formattedPen}`);
          continue;
        }
        existingPens.add(formattedPen.toLowerCase());
        
        let computedMonths = Number(emp.monthsInCurrentUnit) || 0;
        if (emp.dateOfEntry) {
          const entry = new Date(emp.dateOfEntry);
          const now = new Date();
          if (!isNaN(entry.getTime())) {
            computedMonths = (now.getFullYear() - entry.getFullYear()) * 12 + now.getMonth() - entry.getMonth();
            if (computedMonths < 0) computedMonths = 0;
          }
        }
        const newEmpId = `E${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const newEmp = {
          id: newEmpId,
          penNumber: formattedPen,
          name: emp.name || '',
          dob: emp.dob || '',
          category: emp.category || '',
          currentUnit: emp.currentUnit || '',
          homeUnit: emp.homeUnit || '',
          monthsInCurrentUnit: computedMonths,
          workingAs: emp.workingAs || '',
          leaveReason: emp.leaveReason || '',
          leaveMonths: Number(emp.leaveMonths) || 0,
          lightDutyAs: emp.lightDutyAs || '',
          dateOfEntryInService: emp.dateOfEntryInService || emp.dateOfEntry || '',
          dateOfEntry: emp.dateOfEntry || '',
          isDeleted: false,
          isDeceased: emp.isDeceased || false,
          isBadali: emp.isBadali || (emp.category?.toLowerCase() || '').includes('badali') || false,
          suspensionReason: emp.suspensionReason || '',
          deputationTo: emp.deputationTo || '',
          trainingType: emp.trainingType || '',
          workArrangementUnit: emp.workArrangementUnit || '',
          workArrangementFromDate: emp.workArrangementFromDate || '',
          workArrangementToDate: emp.workArrangementToDate || '',
          workArrangementReason: emp.workArrangementReason || '',
          workArrangementOrderNo: emp.workArrangementOrderNo || '',
          distanceToHome: emp.distanceToHome != null ? Number(emp.distanceToHome) : getDistance(emp.currentUnit || '', emp.homeUnit || '')
        };
        batch.set(doc(db, 'employees', newEmpId), newEmp);
        addedEmployees.push(newEmp);
        batchOpsCount++;
        batchCount++;
        
        if (batchOpsCount === 550) {
          await batch.commit();
          batch = safeWriteBatch(db);
          batchOpsCount = 0;
        }
      }
      
      if (batchOpsCount > 0) {
        await batch.commit();
      }

      console.log(`Bulk upload: Successfully added ${batchCount} employees`);
      res.json({ success: true, count: batchCount, employees: addedEmployees });
    } catch (err) {
      console.error('Bulk upload error:', err);
      res.status(500).json({ error: "Failed to upload bulk employees" });
    }
  });

  app.post('/api/employees/bulk-delete', async (req, res) => {
    try {
      const authCheck = await checkPermission(req, 'edit');
      if (!authCheck.allowed || authCheck.user?.role !== 'admin') {
        return res.status(403).json({ error: "Access denied. Only administrators can perform bulk deletions." });
      }
      
      const { ids } = req.body;
      if (!Array.isArray(ids)) {
        return res.status(400).json({ error: "Invalid data format. Expected array of IDs." });
      }
      
      const emps = await fetchCollection('employees');
      const empMap = new Map(emps.map(e => [e.id, e]));
      let batch = safeWriteBatch(db);
      let batchOpsCount = 0;
      let count = 0;
      
      for (const id of ids) {
        const emp = empMap.get(id);
        if (emp && !emp.isDeleted) {
          emp.isDeleted = true;
          batch.set(doc(db, 'employees', id), emp);
          
          const historyId = `H${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
          const historyEvent = {
            id: historyId,
            timestamp: Date.now(),
            createdAt: new Date().toISOString(),
            employeeId: emp.id,
            penNumber: emp.penNumber,
            eventType: 'Deletion (Soft Delete)',
            remarks: 'Employee marked as deleted via bulk delete'
          };
          batch.set(doc(db, 'history', historyId), historyEvent);
          
          batchOpsCount += 2;
          count++;
          
          if (batchOpsCount >= 500) {
            await batch.commit();
            batch = safeWriteBatch(db);
            batchOpsCount = 0;
          }
        }
      }
      
      if (batchOpsCount > 0) {
        await batch.commit();
      }
      
      console.log(`Backend bulk delete finished for ${count} employees`);
      res.json({ success: true, count: count });
    } catch (err: any) {
      console.error("Error in POST /api/employees/bulk-delete:", err);
      res.status(500).json({ error: err.message || "Failed to perform bulk deletion" });
    }
  });

  app.post('/api/units/bulk', async (req, res) => {
    const { units } = req.body;
    if (!db) return res.status(500).json({ error: 'Database not initialized' });
    
    const batch = safeWriteBatch(db);
    for (const u of units) {
      const docRef = doc(db, 'units', u.id || `U_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`);
      batch.set(docRef, { 
        name: u.name,
        abbreviation: u.abbreviation,
        unitCode: u.unitCode,
        district: u.district,
        districtCode: u.districtCode,
        sanctionedStrength: {} 
      });
    }
    await batch.commit();
    res.json({ success: true, count: units.length });
  });

  app.delete('/api/units/:id', async (req, res) => {
    const { id } = req.params;
    if (!db) return res.status(500).json({ error: 'Database not initialized' });

    try {
      await deleteDoc(doc(db, 'units', id));
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/employees/:id', async (req, res) => {
    const { id } = req.params;
    const emps = await fetchCollection('employees');
    const emp = emps.find(e => e.id === id);
    if (emp) {
      const authHeaderCheck = await checkPermission(req, 'edit', emp.currentUnit || '');
      if (!authHeaderCheck.allowed) {
        return res.status(403).json({ error: authHeaderCheck.error });
      }
      
      if (!emp.isDeleted) {
        emp.isDeleted = true;
        await saveDoc('employees', id, emp);
        await addHistory({ employeeId: emp.id, penNumber: emp.penNumber, eventType: 'Deletion (Soft Delete)', remarks: 'Employee marked as deleted' });
        res.json({ success: true });
      } else {
        res.status(400).json({ error: "Employee already deleted" });
      }
    } else {
      res.status(404).json({ error: "Employee not found" });
    }
  });

  app.post('/api/employees/:id/restore', async (req, res) => {
    const { id } = req.params;
    const emps = await fetchCollection('employees');
    const emp = emps.find(e => e.id === id);
    if (emp) {
      const authHeaderCheck = await checkPermission(req, 'edit', emp.currentUnit || '');
      if (!authHeaderCheck.allowed) {
        return res.status(403).json({ error: authHeaderCheck.error });
      }
      
      if (emp.isDeleted) {
        emp.isDeleted = false;
        await saveDoc('employees', id, emp);
        await addHistory({ employeeId: emp.id, penNumber: emp.penNumber, eventType: 'Rejoining', remarks: 'Employee restored from deletion' });
        res.json({ success: true, employee: emp });
      } else {
        res.status(400).json({ error: "Employee is not deleted" });
      }
    } else {
      res.status(404).json({ error: "Employee not found" });
    }
  });

  app.get('/api/employees', async (req, res) => {
    try {
      const emps = await fetchCollection('employees');
      const unitsList = await fetchCollection('units');
      const user = await getCurrentUser(req);
      
      let filteredEmps = (emps || []).filter(e => e && !e.isDeleted && !e.isDeceased);
      const allowedUnits = user && Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
      if (user && user.role !== 'admin' && !allowedUnits.includes('*')) {
        const lowerAllowed = allowedUnits.filter(Boolean).map((n: any) => String(n).toLowerCase().trim());
        filteredEmps = filteredEmps.filter(emp => {
          if (!emp) return false;
          const currentMatch = emp.currentUnit && lowerAllowed.includes(String(emp.currentUnit).toLowerCase().trim());
          const targetMatch = emp.pendingTransfer?.targetUnit && lowerAllowed.includes(String(emp.pendingTransfer.targetUnit).toLowerCase().trim());
          const oldMatch = emp.pendingTransfer?.oldUnit && lowerAllowed.includes(String(emp.pendingTransfer.oldUnit).toLowerCase().trim());
          return currentMatch || targetMatch || oldMatch;
        });
      }

      // Pre-compute units details for fast O(1) lookups
      const unitMap = new Map<string, any>();
      for (const u of (unitsList || [])) {
        if (u && u.name) {
          unitMap.set(String(u.name).toLowerCase().trim(), u);
        }
      }

      const list = filteredEmps.map(emp => {
        let isEligible = false;
        let requiredIncumbencyMonths = 36;
        if (emp && emp.currentUnit && emp.currentUnit !== emp.homeUnit) {
          const distanceVal = emp.distanceToHome ? Number(emp.distanceToHome) : 0;
          if (distanceVal > 300) {
             requiredIncumbencyMonths = 12;
          } else if (distanceVal >= 100) {
             requiredIncumbencyMonths = 24;
          }
          
          const unitKey = String(emp.currentUnit).toLowerCase().trim();
          const unitDetails = unitMap.get(unitKey);
          if (unitDetails && (unitDetails.isSpecialUnit === true || unitDetails.isSpecialUnit === 'true')) {
             requiredIncumbencyMonths = 12;
          }

          if (emp.leaveMonths) {
            requiredIncumbencyMonths += Number(emp.leaveMonths);
          }

          const monthsInVal = emp.monthsInCurrentUnit ? Number(emp.monthsInCurrentUnit) : 0;
          if (monthsInVal >= requiredIncumbencyMonths) {
            isEligible = true;
          }
        }

        // Strip empty/default values to optimize JSON size
        const optimizedEmp: any = {};
        for (const [key, val] of Object.entries(emp)) {
          if (val === "" || val === null || val === undefined) {
            continue;
          }
          if ((key === 'isDeleted' || key === 'isDeceased' || key === 'isBadali') && val === false) {
            continue;
          }
          optimizedEmp[key] = val;
        }

        optimizedEmp.requiredIncumbencyMonths = requiredIncumbencyMonths;
        if (isEligible) {
          optimizedEmp.isEligible = true;
        }

        return optimizedEmp;
      });
      res.json(list);
    } catch (err: any) {
      console.error("Error in GET /api/employees:", err);
      res.status(500).json({ error: err.message || "Failed to load employees list" });
    }
  });

  app.get('/api/employees/deceased', async (req, res) => {
    try {
      const emps = await fetchCollection('employees');
      let list = (emps || []).filter(e => e && !e.isDeleted && e.isDeceased);
      const user = await getCurrentUser(req);
      const allowedUnits = user && Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
      if (user && user.role !== 'admin' && !allowedUnits.includes('*')) {
        const lowerAllowed = allowedUnits.filter(Boolean).map((n: any) => String(n).toLowerCase().trim());
        list = list.filter(emp => emp && emp.currentUnit && lowerAllowed.includes(String(emp.currentUnit).toLowerCase().trim()));
      }
      res.json(list);
    } catch (err: any) {
      console.error("Error in GET /api/employees/deceased:", err);
      res.status(500).json({ error: err.message || "Failed to load deceased employees list" });
    }
  });

  app.post('/api/transfers/apply', async (req, res) => {
      const { employeeId, targetUnit, targetDate, reason, mode } = req.body;
      const emps = await fetchCollection('employees');
      const empIndex = emps.findIndex(e => e.id === employeeId);
      if(empIndex >= 0) {
          const oldUnit = emps[empIndex].currentUnit;
          
          const authCheck = await checkPermission(req, 'transfer', oldUnit || '');
          if (!authCheck.allowed) {
              return res.status(403).json({ error: authCheck.error });
          }

          const user = authCheck.user;
          // Determine transfer mode: non-admins are always unit-accepted (pending),
          // admins can specify 'unit-accepted' or default to 'direct'.
          const transferMode = (user && user.role === 'admin' && mode === 'direct') ? 'direct' : 'unit-accepted';

          if (transferMode === 'unit-accepted') {
              const today = new Date();
              emps[empIndex].pendingTransfer = {
                  targetUnit,
                  targetDate: targetDate || `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
                  reason: reason || 'Manual Transfer',
                  initiatedBy: user ? user.username : 'admin',
                  initiatedAt: today.toISOString(),
                  status: 'pending',
                  oldUnit
              };
              await saveDoc('employees', employeeId, emps[empIndex]);
              
              await addHistory({ 
                employeeId: emps[empIndex].id, 
                penNumber: emps[empIndex].penNumber, 
                eventType: 'Transfer Initiated', 
                oldUnit, 
                newUnit: targetUnit, 
                remarks: `Transfer initiated by ${user ? user.username : 'admin'} to ${targetUnit} (Pending Acceptance)`
              });

              return res.json({ success: true, isPending: true, employee: emps[empIndex] });
          } else {
              // Admin or unrestricted bypass - apply immediately
              emps[empIndex].currentUnit = targetUnit;
              emps[empIndex].monthsInCurrentUnit = 0;
              if (targetDate) {
                emps[empIndex].dateOfEntry = targetDate;
              } else {
                const today = new Date();
                emps[empIndex].dateOfEntry = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
              }
              emps[empIndex].distanceToHome = getDistance(targetUnit, emps[empIndex].homeUnit); 
              emps[empIndex].pendingTransfer = null; // clear any pending transfer
              
              await saveDoc('employees', employeeId, emps[empIndex]);
              await addHistory({ 
                employeeId: emps[empIndex].id, 
                penNumber: emps[empIndex].penNumber, 
                eventType: 'Transfer', 
                oldUnit, 
                newUnit: targetUnit, 
                remarks: reason ? `Transfer Reason: ${reason} (Immediate Admin Override/Bypass)` : 'Immediate Transfer/Admin Override'
              });
              
              return res.json({ success: true, employee: emps[empIndex] });
          }
      } else {
          res.status(404).json({ error: "Employee not found" });
      }
  });

  // ACCEPT PENDING TRANSFER
  app.post('/api/transfers/:employeeId/accept', async (req, res) => {
      const { employeeId } = req.params;
      const emps = await fetchCollection('employees');
      const empIndex = emps.findIndex(e => e.id === employeeId);
      
      if (empIndex === -1) {
          return res.status(404).json({ error: "Employee not found." });
      }

      const emp = emps[empIndex];
      if (!emp.pendingTransfer) {
          return res.status(400).json({ error: "No pending transfer found for this employee." });
      }

      const targetUnit = emp.pendingTransfer.targetUnit;
      const oldUnit = emp.pendingTransfer.oldUnit || emp.currentUnit;

      // Authorization: The logged-in user must have permission over the TARGET/ACCEPTING unit or be an admin
      const authCheck = await checkPermission(req, 'transfer', targetUnit);
      if (!authCheck.allowed) {
          return res.status(403).json({ error: `Access Denied: Only users with transfer access for unit "${targetUnit}" or administrators can accept this transfer.` });
      }

      const user = authCheck.user;

      // Apply the transfer since it's accepted!
      emp.currentUnit = targetUnit;
      emp.monthsInCurrentUnit = 0;
      if (emp.pendingTransfer.targetDate) {
          emp.dateOfEntry = emp.pendingTransfer.targetDate;
      }
      emp.distanceToHome = getDistance(targetUnit, emp.homeUnit);
      const originalRemarks = emp.pendingTransfer.reason;
      
      // Clear the pending transfer
      emp.pendingTransfer = null;

      await saveDoc('employees', employeeId, emp);

      // Add History
      await addHistory({
          employeeId: emp.id,
          penNumber: emp.penNumber,
          eventType: 'Transfer Accepted',
          oldUnit,
          newUnit: targetUnit,
          remarks: `Transfer accepted by ${user?.username || 'user'}. Original reason: ${originalRemarks}`
      });

      res.json({ success: true, employee: emp });
  });

  // REJECT/CANCEL PENDING TRANSFER
  app.post('/api/transfers/:employeeId/reject', async (req, res) => {
      const { employeeId } = req.params;
      const { reason } = req.body;
      const emps = await fetchCollection('employees');
      const empIndex = emps.findIndex(e => e.id === employeeId);

      if (empIndex === -1) {
          return res.status(404).json({ error: "Employee not found." });
      }

      const emp = emps[empIndex];
      if (!emp.pendingTransfer) {
          return res.status(400).json({ error: "No pending transfer found for this employee." });
      }

      const targetUnit = emp.pendingTransfer.targetUnit;
      const oldUnit = emp.pendingTransfer.oldUnit || emp.currentUnit;

      // Authorization: either targetUnit user can reject, or old/source unit (revert/cancel), or admin
      const authCheck = await checkPermission(req, 'transfer');
      if (!authCheck.allowed) {
          return res.status(403).json({ error: authCheck.error });
      }

      const user = authCheck.user;
      const allowedUnits = Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
      const canReject = user.role === 'admin' || 
                        allowedUnits.includes('*') || 
                        allowedUnits.map((n: string) => n.toLowerCase().trim()).includes(targetUnit.toLowerCase().trim()) ||
                        allowedUnits.map((n: string) => n.toLowerCase().trim()).includes(oldUnit.toLowerCase().trim());

      if (!canReject) {
          return res.status(403).json({ error: `Access Denied: Only users from "${targetUnit}", sending depot "${oldUnit}", or an administrator can reject/cancel this transfer.` });
      }

      // Clear the pending transfer code
      emp.pendingTransfer = null;
      await saveDoc('employees', employeeId, emp);

      await addHistory({
          employeeId: emp.id,
          penNumber: emp.penNumber,
          eventType: 'Transfer Rejected',
          oldUnit,
          newUnit: targetUnit,
          remarks: `Transfer rejected/cancelled by ${user?.username || 'user'}${reason ? `. Reason: ${reason}` : ''}`
      });

      res.json({ success: true, employee: emp });
  });

  app.post('/api/transfers/bulk-apply', async (req, res) => {
     const { transfers, mode } = req.body;
     const transferMode = mode === 'direct' ? 'direct' : 'unit-accepted';

     if (!Array.isArray(transfers)) {
         return res.status(400).json({ error: "Invalid data format" });
     }
     
     const authCheck = await checkPermission(req, 'transfer');
     if (!authCheck.allowed) {
       return res.status(403).json({ error: authCheck.error });
     }
     
     const emps = await fetchCollection('employees');
     
     const logins = await fetchCollection('unit_logins');
     const userId = req.headers['x-user-id'] as string;
     const username = req.headers['x-user-username'] as string;
     const user = logins.find(u => u && u.id === userId && (u.username || '').toLowerCase() === (username || '').toLowerCase());
     
     if (user && user.role !== 'admin') {
       for (const t of transfers) {
         const emp = emps.find(e => e.penNumber === t.penNumber);
         if (emp) {
           const allowedUnits = Array.isArray(user.allowedUnits) ? user.allowedUnits : [];
           const allowed = allowedUnits.includes('*') || allowedUnits.includes(emp.currentUnit || '');
           if (!allowed) {
             return res.status(403).json({ error: `You do not have transfer permission for employee "${emp.name}" because they are assigned to unit "${emp.currentUnit}".` });
           }
         }
       }
     }

     const updated = [];
     for (const transfer of transfers) {
         const empIndex = emps.findIndex(e => e.penNumber === transfer.penNumber);
         if (empIndex >= 0) {
             const oldUnit = emps[empIndex].currentUnit;
             const transferReason = transfer.reason || 'Bulk Transfer';

             if (transferMode === 'unit-accepted') {
                 // Pending target unit approval
                 const today = new Date();
                 emps[empIndex].pendingTransfer = {
                     targetUnit: transfer.targetUnit,
                     targetDate: transfer.targetDate || `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
                     reason: transferReason,
                     initiatedBy: username || 'admin',
                     initiatedAt: today.toISOString(),
                     status: 'pending',
                     oldUnit
                 };
                 await saveDoc('employees', emps[empIndex].id, emps[empIndex]);
                 updated.push(emps[empIndex]);

                 await addHistory({ 
                     employeeId: emps[empIndex].id, 
                     penNumber: emps[empIndex].penNumber, 
                     eventType: 'Transfer Initiated', 
                     oldUnit, 
                     newUnit: transfer.targetUnit, 
                     remarks: `Bulk Transfer initiated (Pending acceptance). Reason: ${transferReason}` 
                 });
             } else {
                 // Immediate Bypass / Direct
                 emps[empIndex].currentUnit = transfer.targetUnit;
                 emps[empIndex].monthsInCurrentUnit = 0;
                 if (transfer.targetDate) {
                   emps[empIndex].dateOfEntry = transfer.targetDate;
                 } else {
                   const today = new Date();
                   emps[empIndex].dateOfEntry = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
                 }
                 emps[empIndex].distanceToHome = getDistance(transfer.targetUnit, emps[empIndex].homeUnit);
                 emps[empIndex].pendingTransfer = null; // Clear existing pending transfers
                 
                 await saveDoc('employees', emps[empIndex].id, emps[empIndex]);
                 updated.push(emps[empIndex]);
                 
                 await addHistory({ 
                     employeeId: emps[empIndex].id, 
                     penNumber: emps[empIndex].penNumber, 
                     eventType: 'Bulk Transfer', 
                     oldUnit, 
                     newUnit: transfer.targetUnit, 
                     remarks: `Bulk Transfer applied directly. Reason: ${transferReason}` 
                 });
             }
         }
     }
     res.json({ success: true, updated });
  });

  app.post('/api/employees/:id/work-arrangement', async (req, res) => {
    const { id } = req.params;
    const { targetUnit, fromDate, toDate, reason, orderNo } = req.body;
    const emps = await fetchCollection('employees');
    const emp = emps.find(e => e.id === id);
    if (!emp) return res.status(404).json({ error: "Employee not found" });
    
    emp.workArrangementUnit = targetUnit;
    emp.workArrangementFromDate = fromDate;
    emp.workArrangementToDate = toDate;
    emp.workArrangementReason = reason;
    emp.workArrangementOrderNo = orderNo;
    
    await saveDoc('employees', id, emp);
    await addHistory({ 
      employeeId: emp.id, 
      penNumber: emp.penNumber, 
      eventType: 'Work Arrangement Started', 
      oldUnit: emp.currentUnit, 
      newUnit: targetUnit, 
      remarks: `WA from ${fromDate} to ${toDate}. Reason: ${reason}` 
    });
    
    res.json({ success: true, employee: emp });
  });

  app.post('/api/employees/:id/end-work-arrangement', async (req, res) => {
    const { id } = req.params;
    const emps = await fetchCollection('employees');
    const emp = emps.find(e => e.id === id);
    if (!emp) return res.status(404).json({ error: "Employee not found" });
    
    const waUnit = emp.workArrangementUnit;
    emp.workArrangementUnit = '';
    emp.workArrangementFromDate = '';
    emp.workArrangementToDate = '';
    emp.workArrangementReason = '';
    emp.workArrangementOrderNo = '';
    
    await saveDoc('employees', id, emp);
    await addHistory({ 
      employeeId: emp.id, 
      penNumber: emp.penNumber, 
      eventType: 'Work Arrangement Ended', 
      oldUnit: waUnit, 
      newUnit: emp.currentUnit, 
      remarks: `Returned to parent unit ${emp.currentUnit}` 
    });
    
    res.json({ success: true, employee: emp });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
