import { Component, signal } from '@angular/core';
import { EjemploHttp } from "./domains/Ejemplos/ejemplo-http/ejemplo-http";

@Component({
  selector: 'app-root',
  imports: [EjemploHttp],
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('Front');
}
