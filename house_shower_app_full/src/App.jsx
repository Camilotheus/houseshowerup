import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, onSnapshot, collection, query, updateDoc, setDoc, deleteDoc } from 'firebase/firestore';

// Tailwind CSS is assumed to be available.

// Global variables provided by the Canvas environment.
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// Componente para el mensaje emergente de agradecimiento
const ThanksPopup = ({ onClose }) => (
  <div className="fixed inset-0 bg-gray-900 bg-opacity-70 flex items-center justify-center p-4 z-50">
    <div className="bg-white p-8 rounded-xl shadow-2xl max-w-sm w-full text-center">
      <h3 className="text-2xl font-bold text-gray-800 mb-4">¡Muchas gracias por tu colaboración!</h3>
      <p className="text-gray-600 mb-6">
        Realmente lo apreciamos. En breve te contactaremos para hablar más de los detalles, incluyendo la fecha y hora.
      </p>
      <p className="text-gray-800 font-semibold mb-6"> - CM</p>
      <button
        onClick={onClose}
        className="w-full bg-blue-500 hover:bg-blue-600 text-white font-bold py-3 px-6 rounded-lg focus:outline-none focus:shadow-outline"
      >
        Cerrar
      </button>
    </div>
  </div>
);

// Componente para la confirmación de eliminación
const DeleteConfirmModal = ({ onConfirm, onCancel, giftName }) => (
  <div className="fixed inset-0 bg-gray-900 bg-opacity-70 flex items-center justify-center p-4 z-50">
    <div className="bg-white p-8 rounded-xl shadow-2xl max-w-sm w-full text-center">
      <h3 className="text-xl font-bold text-gray-800 mb-4">¿Estás seguro?</h3>
      <p className="text-gray-600 mb-6">
        Estás a punto de eliminar el regalo: <span className="font-semibold">{giftName}</span>. Esta acción no se puede deshacer.
      </p>
      <div className="flex gap-4">
        <button
          onClick={onCancel}
          className="flex-1 bg-gray-500 hover:bg-gray-600 text-white font-bold py-3 px-6 rounded-lg"
        >
          Cancelar
        </button>
        <button
          onClick={onConfirm}
          className="flex-1 bg-red-500 hover:bg-red-600 text-white font-bold py-3 px-6 rounded-lg"
        >
          Eliminar
        </button>
      </div>
    </div>
  </div>
);

// Componente para ver la imagen en pantalla completa
const ImageModal = ({ imageUrl, onClose }) => (
  <div
    className="fixed inset-0 bg-gray-900 bg-opacity-90 flex items-center justify-center p-4 z-[100]"
    onClick={onClose}
  >
    <div className="max-w-screen-lg max-h-screen-lg flex items-center justify-center">
      <img src={imageUrl} alt="Regalo en grande" className="max-h-full max-w-full object-contain rounded-xl shadow-2xl" />
    </div>
    <button
      onClick={onClose}
      className="absolute top-4 right-4 text-white text-4xl font-bold p-2 leading-none"
    >
      &times;
    </button>
  </div>
);

// The main application component
const App = () => {
  // State for application views and data
  const [view, setView] = useState('login'); // 'login', 'cm', 'guest_list', 'guest_detail'
  const [selectedGift, setSelectedGift] = useState(null);
  const [editingGift, setEditingGift] = useState(null);
  const [gifts, setGifts] = useState([]);
  const [cmPassword, setCmPassword] = useState('');
  const [error, setError] = useState('');
  const [showThanksPopup, setShowThanksPopup] = useState(false);
  const [giftToDelete, setGiftToDelete] = useState(null);
  const [imageModalUrl, setImageModalUrl] = useState(null); // New state for image modal

  // State for Firestore and Auth
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);

  // Initialize Firebase and set up auth state listener
  useEffect(() => {
    if (Object.keys(firebaseConfig).length === 0) {
      console.error("Firebase config is not available.");
      return;
    }

    const app = initializeApp(firebaseConfig);
    const firestore = getFirestore(app);
    const authInstance = getAuth(app);
    setDb(firestore);
    setAuth(authInstance);

    const signIn = async () => {
      try {
        if (initialAuthToken) {
          await signInWithCustomToken(authInstance, initialAuthToken);
        } else {
          await signInAnonymously(authInstance);
        }
      } catch (e) {
        console.error("Firebase auth error:", e);
      }
    };

    signIn();

    const unsubscribe = onAuthStateChanged(authInstance, (user) => {
      if (user) {
        setUserId(user.uid);
      } else {
        setUserId(null);
      }
    });

    return () => unsubscribe();
  }, []);

  // Set up Firestore listener for gifts when the user is authenticated
  useEffect(() => {
    if (!db || !userId) {
      return;
    }

    const giftsPath = `/artifacts/${appId}/public/data/gifts`;
    const q = query(collection(db, giftsPath));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedGifts = [];
      snapshot.forEach((doc) => {
        fetchedGifts.push({ id: doc.id, ...doc.data() });
      });
      setGifts(fetchedGifts);
    }, (err) => {
      console.error("Error fetching gifts:", err);
    });

    return () => unsubscribe();
  }, [db, userId]);

  // Handler for CM login
  const handleCMLogin = () => {
    if (cmPassword === 'inauguracion') {
      setView('cm');
      setError('');
    } else {
      setError('Contraseña incorrecta. Intenta con "inauguracion"');
    }
  };

  const getPlaceholderImageUrl = (name) => {
    return `https://placehold.co/400x200/cccccc/000000?text=${encodeURIComponent(name)}`;
  };
  
  // Helper function to check if a gift is fully taken
  const isGiftTaken = (gift) => {
    const totalSpots = gift.isShared ? (gift.quantity || 1) * (gift.totalContributors || 1) : 1;
    return gift.contributors.length >= totalSpots;
  };

  // Component for adding a new gift
  const AddGiftForm = () => {
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [link, setLink] = useState('');
    const [storeLocation, setStoreLocation] = useState('');
    const [imageUrl, setImageUrl] = useState('');
    const [isShared, setIsShared] = useState(false);
    const [totalContributors, setTotalContributors] = useState(1);
    const [quantity, setQuantity] = useState(1);

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (!db) {
        setError("Database not available.");
        return;
      }
      if (!name) {
        setError('El nombre del regalo es obligatorio.');
        return;
      }

      const newGift = {
        name,
        price: price ? Number(price) : null,
        link: link || null,
        storeLocation: storeLocation || null,
        imageUrl: imageUrl || getPlaceholderImageUrl(name),
        isShared,
        totalContributors: isShared ? totalContributors : 1,
        quantity: quantity,
        contributors: [],
        createdAt: new Date().toISOString()
      };

      try {
        const docRef = doc(collection(db, `/artifacts/${appId}/public/data/gifts`));
        await setDoc(docRef, newGift);
        setName('');
        setPrice('');
        setLink('');
        setStoreLocation('');
        setImageUrl('');
        setIsShared(false);
        setTotalContributors(1);
        setQuantity(1);
        setError('');
      } catch (err) {
        console.error("Error adding gift:", err);
        setError("Error al agregar el regalo. Inténtalo de nuevo.");
      }
    };

    return (
      <form onSubmit={handleSubmit} className="p-6 bg-white rounded-lg shadow-lg">
        <h3 className="text-xl font-bold mb-4">Añadir Nuevo Regalo</h3>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="name">Nombre del Regalo</label>
          <input
            id="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="price">Precio (opcional)</label>
          <input
            id="price"
            type="number"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="storeLocation">Lugar de Compra (opcional)</label>
          <input
            id="storeLocation"
            type="text"
            value={storeLocation}
            onChange={(e) => setStoreLocation(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="imageUrl">URL de la Imagen (opcional)</label>
          <input
            id="imageUrl"
            type="url"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="link">Enlace Sugerido (opcional)</label>
          <input
            id="link"
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
            <label className="block text-gray-700 font-bold mb-2" htmlFor="quantity">Cantidad de Unidades</label>
            <input
              id="quantity"
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
        <div className="mb-4 flex items-center">
          <input
            id="isShared"
            type="checkbox"
            checked={isShared}
            onChange={(e) => setIsShared(e.target.checked)}
            className="mr-2"
          />
          <label htmlFor="isShared" className="text-gray-700 font-bold">Regalo Compartido (varias personas para una unidad)</label>
        </div>
        {isShared && (
          <div className="mb-4">
            <label className="block text-gray-700 font-bold mb-2" htmlFor="contributors">¿Entre cuántas personas (por unidad)?</label>
            <input
              id="contributors"
              type="number"
              min="1"
              value={totalContributors}
              onChange={(e) => setTotalContributors(Number(e.target.value))}
              className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
        )}
        <button
          type="submit"
          className="w-full bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded-lg focus:outline-none focus:shadow-outline"
        >
          Guardar Regalo
        </button>
      </form>
    );
  };
  
  // Component for editing an existing gift
  const EditGiftForm = ({ gift, onSave, onCancel, onReset, onRemoveContributor, onDelete }) => {
    const [name, setName] = useState(gift.name);
    const [price, setPrice] = useState(gift.price || '');
    const [link, setLink] = useState(gift.link || '');
    const [storeLocation, setStoreLocation] = useState(gift.storeLocation || '');
    const [imageUrl, setImageUrl] = useState(gift.imageUrl || '');
    const [isShared, setIsShared] = useState(gift.isShared);
    const [totalContributors, setTotalContributors] = useState(gift.totalContributors || 1);
    const [quantity, setQuantity] = useState(gift.quantity || 1);
    const [contributors, setContributors] = useState(gift.contributors || []);

    const handleSave = async (e) => {
      e.preventDefault();
      const updatedGift = {
        ...gift,
        name,
        price: price ? Number(price) : null,
        link: link || null,
        storeLocation: storeLocation || null,
        imageUrl: imageUrl || getPlaceholderImageUrl(name),
        isShared,
        totalContributors: isShared ? totalContributors : 1,
        quantity: quantity
      };
      onSave(updatedGift);
    };

    const handleReset = () => {
      onReset(gift.id);
    };
    
    const handleRemove = (contributorId) => {
        onRemoveContributor(gift.id, contributorId);
    };

    return (
      <form onSubmit={handleSave} className="p-6 bg-white rounded-lg shadow-lg">
        <h3 className="text-xl font-bold mb-4">Editar Regalo: {gift.name}</h3>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="edit-name">Nombre del Regalo</label>
          <input
            id="edit-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="edit-price">Precio (opcional)</label>
          <input
            id="edit-price"
            type="number"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="edit-storeLocation">Lugar de Compra (opcional)</label>
          <input
            id="edit-storeLocation"
            type="text"
            value={storeLocation}
            onChange={(e) => setStoreLocation(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="edit-imageUrl">URL de la Imagen (opcional)</label>
          <input
            id="edit-imageUrl"
            type="url"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
          <label className="block text-gray-700 font-bold mb-2" htmlFor="edit-link">Enlace Sugerido (opcional)</label>
          <input
            id="edit-link"
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="mb-4">
            <label className="block text-gray-700 font-bold mb-2" htmlFor="edit-quantity">Cantidad de Unidades</label>
            <input
              id="edit-quantity"
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
        <div className="mb-4 flex items-center">
          <input
            id="edit-isShared"
            type="checkbox"
            checked={isShared}
            onChange={(e) => setIsShared(e.target.checked)}
            className="mr-2"
          />
          <label htmlFor="edit-isShared" className="text-gray-700 font-bold">Regalo Compartido (varias personas para una unidad)</label>
        </div>
        {isShared && (
          <div className="mb-4">
            <label className="block text-gray-700 font-bold mb-2" htmlFor="edit-contributors">¿Entre cuántas personas (por unidad)?</label>
            <input
              id="edit-contributors"
              type="number"
              min="1"
              value={totalContributors}
              onChange={(e) => setTotalContributors(Number(e.target.value))}
              className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-4 mb-4">
          <button
            type="submit"
            className="flex-1 bg-green-500 hover:bg-green-600 text-white font-bold py-2 px-4 rounded-lg focus:outline-none focus:shadow-outline"
          >
            Guardar Cambios
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-lg focus:outline-none focus:shadow-outline"
          >
            Cancelar
          </button>
        </div>
        {contributors.length > 0 && (
          <>
            <h4 className="font-semibold mt-4">Colaboradores actuales:</h4>
            <ul className="list-none p-0 mb-2">
                {contributors.map((contributor, idx) => (
                    <li key={idx} className="flex justify-between items-center bg-gray-100 rounded-lg p-2 my-1">
                        <span>{contributor.name}</span>
                        <button 
                            type="button"
                            onClick={() => handleRemove(contributor.id)}
                            className="text-red-500 hover:text-red-700 font-bold text-sm"
                        >
                            &times;
                        </button>
                    </li>
                ))}
            </ul>
            <button
              type="button"
              onClick={handleReset}
              className="w-full bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-4 rounded-lg focus:outline-none focus:shadow-outline mt-2"
            >
              Dejar Disponible (Borrar todos)
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => onDelete(gift.id, gift.name)}
          className="w-full bg-red-700 hover:bg-red-800 text-white font-bold py-2 px-4 rounded-lg focus:outline-none focus:shadow-outline mt-4"
        >
          Eliminar Regalo Completamente
        </button>
      </form>
    );
  };
  
  // Component for guests to choose a gift
  const GuestDetail = () => {
    const [name, setName] = useState('');
    const [sharedNames, setSharedNames] = useState([]);
    const [newSharedName, setNewSharedName] = useState('');
    const isShared = selectedGift.isShared;
    const totalUnits = selectedGift.quantity || 1;
    const contributorsPerUnit = isShared ? (selectedGift.totalContributors || 1) : 1;
    const totalSpots = isShared ? totalUnits * contributorsPerUnit : 1;
    const currentContributorsCount = selectedGift.contributors.length;
    const myGroupSize = (name ? 1 : 0) + sharedNames.length;
    const availableSpotsForMyGroup = isShared ? Math.min(contributorsPerUnit, totalSpots - currentContributorsCount) : 1;
    const isFull = currentContributorsCount >= totalSpots;
    const canAddMoreToMyGroup = myGroupSize < availableSpotsForMyGroup;
    
    // Check if the user is a contributor to this gift
    const isMyGift = selectedGift.contributors.some(c => c.userId === userId);

    const handleConfirmSelection = async () => {
        if (!db) {
            setError("Database not available.");
            return;
        }

        if (!name) {
            setError("Por favor, ingresa tu nombre.");
            return;
        }

        const newContributors = [
            ...selectedGift.contributors,
            { name, userId: userId || crypto.randomUUID(), id: crypto.randomUUID() },
            ...sharedNames.map(n => ({ name: n, userId: userId || crypto.randomUUID(), id: crypto.randomUUID() }))
        ];
        
        try {
            const giftDocRef = doc(db, `/artifacts/${appId}/public/data/gifts/${selectedGift.id}`);
            await updateDoc(giftDocRef, {
                contributors: newContributors
            });
            setShowThanksPopup(true);
            setError('');
        } catch (err) {
            console.error("Error confirming choice:", err);
            setError("Error al confirmar tu elección. Inténtalo de nuevo.");
        }
    };

    const addSharedPerson = () => {
      if (newSharedName && myGroupSize < availableSpotsForMyGroup) {
        setSharedNames([...sharedNames, newSharedName]);
        setNewSharedName('');
      } else if (newSharedName) {
        setError(`Ya has alcanzado el número máximo de ${availableSpotsForMyGroup} personas para tu grupo.`);
      }
    };

    return (
      <div className="p-6 bg-white rounded-lg shadow-lg max-w-lg mx-auto w-full">
        <h2 className="text-2xl font-bold mb-4">{selectedGift.name}</h2>
        <button onClick={() => setImageModalUrl(selectedGift.imageUrl)} className="w-full">
            <img src={selectedGift.imageUrl} alt={selectedGift.name} className="w-full h-auto object-cover rounded-lg mb-4 cursor-pointer" />
        </button>
        {selectedGift.price && <p className="text-gray-700 mb-2">Precio sugerido: ${selectedGift.price}</p>}
        {selectedGift.storeLocation && <p className="text-gray-700 mb-2">Lugar de compra: {selectedGift.storeLocation}</p>}
        {selectedGift.link && (
          <p className="text-gray-700 mb-4 break-words">
            Enlace: <a href={selectedGift.link} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">{selectedGift.link}</a>
          </p>
        )}

        <p className="font-semibold mb-2">Unidades disponibles: {totalUnits} | Personas por unidad: {contributorsPerUnit}</p>
        
        {isFull ? (
            <p className="text-center text-red-500 font-bold my-4">Este regalo ya ha sido escogido por el número máximo de personas.</p>
        ) : (
            <>
                <div className="mb-4">
                  <label className="block text-gray-700 font-bold mb-2" htmlFor="guestName">Tu Nombre</label>
                  <input
                    id="guestName"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                    disabled={isMyGift}
                  />
                </div>
        
                {isShared && (
                  <div className="mb-4 p-4 bg-gray-100 rounded-lg">
                    <h4 className="font-bold mb-2">¡Este es un regalo compartido!</h4>
                    <p className="text-gray-600 mb-2">Tú y {contributorsPerUnit - 1} persona{contributorsPerUnit > 2 ? 's' : ''} más pueden unirse para regalar una unidad de este ítem.</p>
                    <p className="font-semibold mt-2">Tu grupo (incluyéndote): {myGroupSize} / {availableSpotsForMyGroup} cupos</p>
                    <ul className="list-disc list-inside mb-2">
                        {name && <li className="font-semibold">{name} (Tu nombre)</li>}
                        {sharedNames.map((n, index) => <li key={index}>{n}</li>)}
                    </ul>
                    {canAddMoreToMyGroup && (
                      <div className="flex mt-2">
                        <input
                          type="text"
                          placeholder={`Nombre de otra persona (${availableSpotsForMyGroup - myGroupSize} más)`}
                          value={newSharedName}
                          onChange={(e) => setNewSharedName(e.target.value)}
                          className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 mr-2"
                        />
                        <button
                          onClick={addSharedPerson}
                          className="bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-lg"
                        >
                          Añadir
                        </button>
                      </div>
                    )}
                  </div>
                )}
            </>
        )}
        
        {error && <p className="text-red-500 text-sm mb-4">{error}</p>}
        
        <div className="flex flex-col sm:flex-row gap-4 mt-4">
          <button
            onClick={() => setView('guest_list')}
            className="flex-1 bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-lg focus:outline-none focus:shadow-outline"
          >
            Volver
          </button>
          {!isFull && (
            <button
              onClick={handleConfirmSelection}
              className="flex-1 bg-green-500 hover:bg-green-600 text-white font-bold py-2 px-4 rounded-lg focus:outline-none focus:shadow-outline"
              disabled={!name || myGroupSize < 1 || isMyGift}
            >
              Escoger Regalo
            </button>
          )}
        </div>
      </div>
    );
  };
  
  const handleUpdateGift = async (updatedGift) => {
    if (!db) return;
    try {
      const giftDocRef = doc(db, `/artifacts/${appId}/public/data/gifts/${updatedGift.id}`);
      await setDoc(giftDocRef, updatedGift);
      setEditingGift(null);
    } catch (err) {
      console.error("Error updating gift:", err);
      setError("Error al actualizar el regalo. Inténtalo de nuevo.");
    }
  };

  const handleResetGift = async (giftId) => {
    if (!db) return;
    try {
      const giftDocRef = doc(db, `/artifacts/${appId}/public/data/gifts/${giftId}`);
      await updateDoc(giftDocRef, {
        contributors: []
      });
      setEditingGift(null);
    } catch (err) {
      console.error("Error resetting gift:", err);
      setError("Error al dejar el regalo disponible. Inténtalo de nuevo.");
    }
  };
  
  const handleRemoveContributor = async (giftId, contributorId) => {
      if (!db) return;
      try {
          const giftDocRef = doc(db, `/artifacts/${appId}/public/data/gifts/${giftId}`);
          const giftToUpdate = gifts.find(g => g.id === giftId);
          if (giftToUpdate) {
              const updatedContributors = giftToUpdate.contributors.filter(c => c.id !== contributorId);
              await updateDoc(giftDocRef, {
                  contributors: updatedContributors
              });
          }
      } catch (err) {
          console.error("Error removing contributor:", err);
          setError("Error al quitar el colaborador. Inténtalo de nuevo.");
      }
  };
  
  const handleDeleteGift = async (giftId) => {
    if (!db) return;
    try {
      const giftDocRef = doc(db, `/artifacts/${appId}/public/data/gifts/${giftId}`);
      await deleteDoc(giftDocRef);
      setEditingGift(null);
      setGiftToDelete(null); // Close the confirmation modal
    } catch (err) {
      console.error("Error deleting gift:", err);
      setError("Error al eliminar el regalo. Inténtalo de nuevo.");
    }
  };

  const renderContent = () => {
    switch (view) {
      case 'login':
        return (
          <div className="p-8 max-w-sm mx-auto bg-gray-100 rounded-xl shadow-md space-y-4">
            <h1 className="text-3xl font-bold text-center text-gray-800">Inauguración de Casa</h1>
            <p className="text-center text-gray-600">¿Eres un CM o un Invitado?</p>
            <div className="flex flex-col space-y-4">
              <button
                onClick={() => setView('guest_list')}
                className="bg-blue-500 hover:bg-blue-600 text-white font-bold py-3 px-6 rounded-lg shadow-md"
              >
                Soy Invitado
              </button>
              <div className="flex items-center space-x-2">
                <input
                  type="password"
                  placeholder="Contraseña de CM"
                  value={cmPassword}
                  onChange={(e) => setCmPassword(e.target.value)}
                  className="flex-1 px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={handleCMLogin}
                  className="bg-purple-500 hover:bg-purple-600 text-white font-bold py-3 px-6 rounded-lg shadow-md"
                >
                  Soy CM
                </button>
              </div>
              {error && <p className="text-red-500 text-center">{error}</p>}
            </div>
          </div>
        );
      case 'cm':
        return (
          <div className="p-4 md:p-8 max-w-7xl mx-auto bg-gray-100 rounded-xl shadow-md">
            <h1 className="text-3xl font-bold mb-6 text-center text-gray-800">Panel de Control de CM</h1>
            <div className="grid lg:grid-cols-3 gap-8">
              <div className="lg:col-span-1 space-y-4">
                {editingGift ? (
                  <EditGiftForm
                    gift={editingGift}
                    onSave={handleUpdateGift}
                    onCancel={() => setEditingGift(null)}
                    onReset={handleResetGift}
                    onRemoveContributor={handleRemoveContributor}
                    onDelete={(id, name) => setGiftToDelete({ id, name })}
                  />
                ) : (
                  <AddGiftForm />
                )}
                <button
                  onClick={() => setView('login')}
                  className="w-full bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-lg mt-4"
                >
                  Cerrar Sesión
                </button>
              </div>
              <div className="lg:col-span-2">
                <h2 className="text-2xl font-bold mb-4">Lista de Regalos</h2>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
                  {gifts.length === 0 ? (
                    <p className="text-gray-600 col-span-full">Aún no hay regalos en la lista.</p>
                  ) : (
                    gifts.map((gift) => {
                      const isTaken = isGiftTaken(gift);
                      return (
                        <button key={gift.id} onClick={() => setEditingGift(gift)} className="w-full text-left">
                          <div className={`
                            p-4 bg-white rounded-lg shadow-sm border border-gray-200 transition-all duration-300 transform
                            ${isTaken ? 'opacity-70' : 'hover:scale-105 hover:shadow-lg'}
                            relative
                          `}>
                            <div className="flex items-center mb-4">
                                <img src={gift.imageUrl} alt={gift.name} className="w-16 h-16 object-cover rounded-lg mr-4" />
                                <div className="flex-1">
                                    <h3 className="font-bold text-lg text-gray-800">{gift.name}</h3>
                                    {gift.price && <p className="text-sm text-gray-500">Precio: ${gift.price}</p>}
                                </div>
                                <span className={`text-xs font-semibold px-2 py-1 rounded-full ${isTaken ? 'bg-green-500 text-white' : 'bg-yellow-400 text-white'} `}>
                                    {isTaken ? 'Tomado' : 'Disponible'}
                                </span>
                            </div>
                            
                            <div className="border-t pt-2 mt-2">
                                <p className="text-sm text-gray-500">Unidades: {gift.quantity || 1} | Personas por unidad: {gift.totalContributors || 1}</p>
                                {gift.contributors.length > 0 && (
                                    <p className="font-semibold text-xs mt-2">Tomado por: {gift.contributors.length} persona(s)</p>
                                )}
                            </div>
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
            {giftToDelete && (
              <DeleteConfirmModal
                onConfirm={() => handleDeleteGift(giftToDelete.id)}
                onCancel={() => setGiftToDelete(null)}
                giftName={giftToDelete.name}
              />
            )}
          </div>
        );
      case 'guest_list':
        return (
          <div className="p-4 md:p-8 max-w-7xl mx-auto bg-gray-100 rounded-xl shadow-md">
            <h1 className="text-3xl font-bold mb-6 text-center text-gray-800">Escoge tu Regalo</h1>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
              {gifts.length === 0 ? (
                <p className="text-center text-gray-600 col-span-full">Aún no hay regalos en la lista. ¡Vuelve más tarde!</p>
              ) : (
                gifts.map((gift) => {
                  const isTaken = isGiftTaken(gift);
                  return (
                    <button
                      key={gift.id}
                      onClick={() => {
                        if (!isTaken) {
                          setSelectedGift(gift);
                          setView('guest_detail');
                        } else {
                          setError('Este regalo ya ha sido escogido por el número máximo de personas.');
                          setTimeout(() => setError(''), 3000); // Clear error after 3 seconds
                        }
                      }}
                      className={`
                        relative p-0 bg-white rounded-xl shadow-md hover:shadow-lg transition-all duration-300
                        ${isTaken ? 'opacity-50 cursor-not-allowed' : 'hover:scale-105'
                      }`}
                      disabled={isTaken}
                    >
                      <img src={gift.imageUrl} alt={gift.name} className="w-full h-48 object-cover rounded-t-xl mb-4" />
                      <div className="p-4">
                        <h3 className="font-bold text-xl mb-2 text-gray-800">{gift.name}</h3>
                        {gift.price && <p className="text-sm text-gray-600 mb-1">Precio sugerido: ${gift.price}</p>}
                        {gift.storeLocation && <p className="text-sm text-gray-600 mb-2">Lugar de compra: {gift.storeLocation}</p>}
                        <p className="text-sm text-gray-600">Unidades: {gift.quantity || 1} | Personas por unidad: {gift.totalContributors || 1}</p>
                      </div>
                      
                      {isTaken && (
                        <div className="absolute inset-0 bg-gray-900 bg-opacity-70 flex items-center justify-center rounded-xl">
                          <span className="text-white text-2xl font-bold">Tomado</span>
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            <button
              onClick={() => setView('login')}
              className="w-full bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-lg mt-8"
            >
              Volver
            </button>
            {error && <div className="fixed bottom-4 left-1/2 -translate-x-1/2 p-4 bg-red-500 text-white rounded-lg shadow-lg">{error}</div>}
          </div>
        );
      case 'guest_detail':
        return <GuestDetail />;
      default:
        return null;
    }
  };

  const handleCloseThanksPopup = () => {
    setShowThanksPopup(false);
    setView('guest_list');
  };

  return (
    <div className="min-h-screen bg-gray-200 flex items-center justify-center font-sans p-4">
      {renderContent()}
      {showThanksPopup && <ThanksPopup onClose={handleCloseThanksPopup} />}
      {imageModalUrl && <ImageModal imageUrl={imageModalUrl} onClose={() => setImageModalUrl(null)} />}
    </div>
  );
};

export default App;
