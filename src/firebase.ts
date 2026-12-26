import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDLeN44kunB7Mt-iLwnhYfE2W8n4p47M5M',
  authDomain: 'lotto-3d-4d-6d.firebaseapp.com',
  projectId: 'lotto-3d-4d-6d',
  storageBucket: 'lotto-3d-4d-6d.firebasestorage.app',
  messagingSenderId: '349451564605',
  appId: '1:349451564605:web:42c18b12f4e62904395c54',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
