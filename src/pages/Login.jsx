import { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
// Importamos la función que dispara la petición HTTP al Backend
import { loginRequest } from '../services/api';
// Traemos el contexto global de autenticación
import { AuthContext } from '../context/AuthContext';

const Login = () => {
  // 1. ESTADOS LOCALES DEL FORMULARIO
  const [nombre, setNombre] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('');
  
  const { loginAuth } = useContext(AuthContext);
  const navigate = useNavigate();
  const retryCount = useRef(0);

  // Función de login con reintento automático para Cold Start (errores 502/503/504)
  const performLogin = async (credentials) => {
    try {
      const response = await loginRequest(credentials);
      return response;
    } catch (err) {
      const status = err.response?.status;
      // Si el servidor está despertando (Render/Vercel cold start)
      if ((status === 502 || status === 503 || status === 504 || !status) && retryCount.current < 5) {
        retryCount.current += 1;
        setLoadingMsg(`El servidor se está iniciando (intento ${retryCount.current}/5). Por favor, espere...`);
        // Esperar 3 segundos antes del reintento
        await new Promise(resolve => setTimeout(resolve, 3500));
        return performLogin(credentials);
      }
      throw err;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    setLoadingMsg('Verificando credenciales...');
    retryCount.current = 0;

    try {
      const response = await performLogin({ nombre, password });
      
      const { user, token } = response.data;
      loginAuth(user, token);
      localStorage.setItem('usuario', JSON.stringify(user));

      if (user.rol === 'admin') {
        navigate('/'); 
      } else {
        navigate('/operario');
      }

    } catch (err) {
      console.error("Error en el proceso de Login:", err);
      const msg = err.response?.data?.message || 'Error de conexión. El servidor podría estar en mantenimiento.';
      setError(msg);
      setLoadingMsg('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="vista-login-pantalla-completa">
      <div className="tarjeta-formulario-blanca login-compacto">
        <h2 className="login-titulo">⚡ APGgestor</h2>
        <p className="subtitulo-formulario">Introduce tus credenciales de la empresa</p>
        
        {error && (
          <div className="alerta-sistema error">
            {error}
          </div>
        )}

        {loadingMsg && !error && (
          <div className="alerta-sistema" style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
            {loadingMsg}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="campo-formulario">
            <label>Nombre de Usuario:</label>
            <input 
              type="text" 
              placeholder="Ej: Carlos Gómez"
              value={nombre} 
              onChange={(e) => setNombre(e.target.value)} 
              disabled={isSubmitting}
              required 
            />
          </div>
          
          <div className="campo-formulario">
            <label>Contraseña:</label>
            <input 
              type="password" 
              placeholder="Contraseña de 4 dígitos"
              value={password} 
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={isSubmitting}
              required 
            />
          </div>
          
          <button type="submit" disabled={isSubmitting} className="boton-formulario">
            {isSubmitting ? 'Cargando...' : 'Ingresar al Sistema'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;