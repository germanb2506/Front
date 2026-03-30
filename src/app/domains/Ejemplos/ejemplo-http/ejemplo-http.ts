import { Component, inject, signal } from '@angular/core';
import { ConsumoHttp } from '../../../core/services/Ejemplos/consumo-http';
import { JsonPipe } from '@angular/common';

@Component({
  selector: 'app-ejemplo-http',
  standalone: true,
  imports: [JsonPipe],
  templateUrl: './ejemplo-http.html',
  styleUrl: './ejemplo-http.css',
})
export class EjemploHttp {
  public readonly consumoHttp = inject(ConsumoHttp);
  
  public datosManuales = signal<any>(null);
  public cargando = signal(false);

  // 1. Observable
  consumirObservable() {
    this.cargando.set(true);
    this.datosManuales.set({ info: 'Iniciando stream...' });
    
    this.consumoHttp.getProductsObservable().subscribe({
      next: (res) => {
        this.datosManuales.set(res);
        this.cargando.set(false);
      },
      error: (err) => {
        this.datosManuales.set({ error: 'Fallo en el stream' });
        this.cargando.set(false);
      }
    });
  }

  // 2. Async/Await
  async consumirAsync() {
    this.cargando.set(true);
    this.datosManuales.set({ info: 'Esperando promesa...' });
    try {
      const res = await this.consumoHttp.getProductsAsync();
      this.datosManuales.set(res);
    } catch (err) {
      this.datosManuales.set({ error: 'Promesa rechazada' });
    } finally {
      this.cargando.set(false);
    }
  }

  // 3. Resource Trigger
  dispararPostResource() {
    this.consumoHttp.payload.set({ 
      nombre: 'Smartphone Premium', 
      rol: 'Angular 21 Expert' 
    });
  }
}
