<script setup lang="ts">
import { onMounted, watch } from 'vue';
import { usePhraseCatalog } from '../composables/usePhraseCatalog.js';
import { DEFAULT_MODEL_ID } from '../constants/models.js';
import PhraseFilterBar from './PhraseFilterBar.vue';
import PhraseList from './PhraseList.vue';
import PaginationBar from './PaginationBar.vue';

const props = withDefaults(
  defineProps<{
    selectedModel?: string;
    activeModelId?: string;
    ready?: boolean;
  }>(),
  {
    selectedModel: DEFAULT_MODEL_ID,
    activeModelId: DEFAULT_MODEL_ID,
    ready: true,
  }
);

const {
  phrases,
  pagination,
  selectedModel: catalogSelectedModel,
  activeFilter,
  isLoading,
  errorState,
  fetchCatalog,
  setFilter,
  setSelectedModel,
  changePage,
  onPhraseCreated,
} = usePhraseCatalog(props.selectedModel);

watch(
  [() => props.ready, () => props.selectedModel],
  ([isReady, newModel], [wasReady]) => {
    if (!isReady) {
      if (newModel) {
        catalogSelectedModel.value = newModel;
      }
      return;
    }

    if (!wasReady) {
      if (newModel && catalogSelectedModel.value !== newModel) {
        catalogSelectedModel.value = newModel;
        pagination.value.page = 1;
      }
      fetchCatalog();
      return;
    }

    if (newModel) {
      setSelectedModel(newModel);
    }
  }
);

onMounted(() => {
  if (props.ready) {
    fetchCatalog();
  }
});

defineExpose({
  onPhraseCreated,
  fetchCatalog,
  phrases,
  activeFilter,
  pagination,
  errorState,
});
</script>

<template>
  <section class="space-y-4 relative">
    <PhraseFilterBar
      :total-count="pagination.total"
      :active-filter="activeFilter"
      @change-filter="setFilter"
    />

    <PhraseList
      :phrases="phrases"
      :is-loading="isLoading"
    />

    <PaginationBar
      v-if="pagination.total > 0"
      :page="pagination.page"
      :total-pages="pagination.totalPages"
      :total="pagination.total"
      :disabled="isLoading"
      @change-page="changePage"
    />
  </section>
</template>
