import { registerRootComponent } from 'expo';
// Charge la tâche GPS d'arrière-plan avant tout rendu.
import './src/lib/store';
import App from './App';

registerRootComponent(App);
