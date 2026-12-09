
import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { providePrimeNG } from 'primeng/config';
import { MessageService, ConfirmationService } from 'primeng/api';
import Aura from '@primeuix/themes/aura';
import { definePreset } from '@primeuix/themes';
import { routes } from './app.routes';
import { loadingInterceptor } from './core/interceptors/loading.interceptor';
import { authInterceptor } from './core/interceptors/auth.interceptor';

// CONNECT Custom PrimeNG Theme
const ConnectPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#f5efff',
      100: '#e9d9ff',
      200: '#d4b7ff',
      300: '#b98aff',
      400: '#9854ef',
      500: '#6a25de',
      600: '#5b1cc4',
      700: '#48169f',
      800: '#38117d',
      900: '#2b105e',
      950: '#1b093c'
    },
    colorScheme: {
      light: {
        primary: {
          color: '{primary.500}',
          inverseColor: '#ffffff',
          hoverColor: '{primary.600}',
          activeColor: '{primary.700}'
        }
      },
      dark: {
        primary: {
          color: '{primary.400}',
          inverseColor: '#ffffff',
          hoverColor: '{primary.300}',
          activeColor: '{primary.200}'
        }
      }
    }
  }
});

// Angular Application Configuration
export const appConfig: ApplicationConfig = {
  providers: [
    // Angular Router
    provideRouter(routes),

    // Angular 21 Zoneless Change Detection
    provideZonelessChangeDetection(),

    // HTTP Client
    provideHttpClient(
      withFetch(),
      withInterceptors([loadingInterceptor, authInterceptor])
    ),

    // PrimeNG Custom Theme
    providePrimeNG({
      theme: {
        preset: ConnectPreset,
        options: {
          darkModeSelector: '.app-dark',
          cssLayer: {
            name: 'primeng',
            order: 'theme, base, primeng'
          }
        }
      }
    }),

    // PrimeNG Global Services
    MessageService,
    ConfirmationService
  ]
};
