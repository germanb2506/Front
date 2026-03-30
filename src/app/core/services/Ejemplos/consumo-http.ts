import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { effect, inject, Injectable, Injector, signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class ConsumoHttp {
  private readonly httpClient = inject(HttpClient);
  private readonly url = 'https://dummyjson.com/';


  //Ejemplo de consumo http con Observable
  getProductsObservable(): Observable<any> {
    return this.httpClient.get(`${this.url}products`);
  }
  // Ejemplo de consumo http con Promise
  getProductsPromise(): Promise<any> {
    // 2. Envolvemos la petición para convertir el Observable en Promise
    return firstValueFrom(this.httpClient.get(`${this.url}products`));
  }
  //Ejemplo de consumo http con async/await
  async getProductsAsync(): Promise<any> {
    const response = await firstValueFrom(this.httpClient.get(`${this.url}products`));
    return response;
  }
  //Ejemplo de consumo http con async/await y Promise
  async getProductsAsyncPromise(): Promise<any> {
    const response = await this.getProductsPromise();
    return response;
  }
  //Ejemplo de consumo http con httpResource

  private readonly injector = inject(Injector);
  constructor() {
    // Registramos el monitoreo apenas se crea el servicio
    this.monitorearRecursos({
      'ProductosPOST': this.productsResource
    });
  }
  private monitorearRecursos(recursos: Record<string, HttpResourceRef<any>>) {
    Object.entries(recursos).forEach(([nombre, recurso]) => {
      // Usamos el injector para que el efecto sea legal fuera de las propiedades
      effect(() => {
        if (recurso.isLoading()) {
          console.log(`⏳ [${nombre}] Cargando...`);
        }

        const error = recurso.error();
        if (error) {
          console.error(`❌ [${nombre}] Error detectado:`, error);
        }

        const data = recurso.value();
        if (data) {
          console.log(`✅ [${nombre}] Datos listos:`, data);
        }
      }, { injector: this.injector });
    });
  }
  ///Esto es obligatorio para usr httpResource
  payload = signal({ nombre: 'Andres', rol: 'Dev' });
  productsResource = httpResource(() => ({ url: `${this.url}products/add`, method: 'POST', body: this.payload }));
}
