import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc, getFirestore, onSnapshot, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { COLUMNS, changeChart, createChart, expandChart } from "./model.mjs";

export function connectFirebase(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const chartRef = uid => doc(db, "users", uid, "charts", "classroom");

  return {
    onUser: callback => onAuthStateChanged(auth, callback),
    signIn: () => signInWithPopup(auth, new GoogleAuthProvider()),
    signOut: () => signOut(auth),
    watch: (uid, onChart, onError) => onSnapshot(
      chartRef(uid), { includeMetadataChanges: true },
      snapshot => {
        if (snapshot.exists()) onChart(expandChart(snapshot.data()), snapshot.metadata.fromCache);
        else if (!snapshot.metadata.fromCache) onChart(createChart(), false);
      },
      onError
    ),
    change: (uid, action) => runTransaction(db, async transaction => {
      const ref = chartRef(uid);
      const snapshot = await transaction.get(ref);
      const chart = changeChart(snapshot.exists() ? snapshot.data() : createChart(), action);
      transaction.set(ref, { ...chart, columns: COLUMNS });
    })
  };
}
