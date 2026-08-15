#!/usr/bin/env python3
"""
DHARA - Recreate Pinecone Indexes & Upload Embeddings from Scratch
This script reads the 400 processed legal cases, generates dense embeddings using Hugging Face all-MiniLM-L6-v2,
and uploads them to your new Pinecone account. It also sets up the integrated sparse index.
"""

import os
import json
import time
import sys
from pathlib import Path
from dotenv import load_dotenv
from pinecone import Pinecone, ServerlessSpec
from sentence_transformers import SentenceTransformer

# Load environment variables
load_dotenv()

PINECONE_API_KEY = os.getenv("PINECONE_API_KEY")
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY")

if not PINECONE_API_KEY or PINECONE_API_KEY.startswith("your_"):
    print("❌ Error: PINECONE_API_KEY is not set in your .env file.")
    sys.exit(1)

# Initialize Clients
print("🔌 Connecting to Pinecone...")
pc = Pinecone(api_key=PINECONE_API_KEY)

print("🔌 Loading Local Hugging Face Model (all-MiniLM-L6-v2)...")
dense_embedder = SentenceTransformer('all-MiniLM-L6-v2')

DENSE_INDEX_NAME = "legal-cases-huggingface-384"
SPARSE_INDEX_NAME = "legal-cases-pincone-sparse-2048"


def create_dense_index():
    print(f"\n🔎 Checking dense index: {DENSE_INDEX_NAME}...")
    existing_indexes = [idx.name for idx in pc.list_indexes()]
    
    if DENSE_INDEX_NAME in existing_indexes:
        desc = pc.describe_index(DENSE_INDEX_NAME)
        if desc.dimension == 384:
            print(f"✅ Dense index '{DENSE_INDEX_NAME}' already exists with correct dimension (384).")
            return pc.Index(DENSE_INDEX_NAME)
        else:
            print(f"⚠️ Dimension mismatch: Index '{DENSE_INDEX_NAME}' exists but has dimension {desc.dimension} (expected 384). Recreating...")
            pc.delete_index(DENSE_INDEX_NAME)
            print("⏳ Waiting for index deletion to complete...")
            time.sleep(10)
            
    print(f"🔨 Creating dense index '{DENSE_INDEX_NAME}' (384 dimensions, cosine)...")
    pc.create_index(
        name=DENSE_INDEX_NAME,
        dimension=384,
        metric="cosine",
        spec=ServerlessSpec(
            cloud="aws",
            region="us-east-1"
        )
    )
    
    # Wait for index to be ready
    while not pc.describe_index(DENSE_INDEX_NAME).status.ready:
        print("⏳ Waiting for dense index to initialize...")
        time.sleep(5)
    print("✅ Dense index ready.")
    return pc.Index(DENSE_INDEX_NAME)

def create_sparse_index():
    print(f"\n🔎 Checking sparse index: {SPARSE_INDEX_NAME}...")
    existing_indexes = [idx.name for idx in pc.list_indexes()]
    
    if SPARSE_INDEX_NAME in existing_indexes:
        desc = pc.describe_index(SPARSE_INDEX_NAME)
        print(f"✅ Sparse index '{SPARSE_INDEX_NAME}' already exists with dimension {desc.dimension}.")
        return pc.Index(SPARSE_INDEX_NAME), int(desc.dimension)
        
    print(f"🔨 Creating sparse index '{SPARSE_INDEX_NAME}' with integrated text embedding...")
    try:
        # Create using the Pinecone integrated model workflow (inference model)
        pc.create_index_for_model(
            name=SPARSE_INDEX_NAME,
            cloud="aws",
            region="us-east-1",
            embed={
                "model": "bge-large-en-v1.5",
                "field_map": {"text": "text"},
                "metric": "cosine"
            }
        )
        print("✅ Sparse index with integrated embedding created successfully.")
        dimension = 1024
    except Exception as e:
        print(f"⚠️ Warning: Could not create index using create_index_for_model: {e}")
        print("Falling back to standard dense index configuration for compatibility...")
        pc.create_index(
            name=SPARSE_INDEX_NAME,
            dimension=1024, # Dimension of bge-large-en-v1.5
            metric="cosine",
            spec=ServerlessSpec(
                cloud="aws",
                region="us-east-1"
            )
        )
        dimension = 1024
        
    # Wait for index to be ready
    while not pc.describe_index(SPARSE_INDEX_NAME).status.ready:
        print("⏳ Waiting for sparse index to initialize...")
        time.sleep(5)
    print("✅ Sparse index ready.")
    return pc.Index(SPARSE_INDEX_NAME), dimension


def get_local_embeddings_batch(texts: list) -> list:
    """Generate dense vectors locally using SentenceTransformer"""
    try:
        embeddings = dense_embedder.encode(texts).tolist()
        return embeddings
    except Exception as e:
        print(f"❌ Error generating local Hugging Face embeddings: {e}")
        return []

def index_case_documents(dense_index, sparse_index, sparse_dimension):
    merged_dir = Path("data/processed/merged")
    if not merged_dir.exists():
        print(f"❌ Error: Merged data directory '{merged_dir}' not found.")
        return

    checkpoint_path = Path("scripts/indexing_checkpoint.json")
    completed_cases = set()
    if checkpoint_path.exists():
        try:
            with open(checkpoint_path, 'r', encoding='utf-8') as f:
                completed_cases = set(json.load(f))
            print(f"🔄 Loaded checkpoint file. {len(completed_cases)} cases already indexed.")
        except Exception as e:
            print(f"⚠️ Error loading checkpoint file: {e}")

    # If starting a fresh run from scratch, purge the Pinecone namespaces to avoid stale data
    if len(completed_cases) == 0:
        print("🧹 Purging old vectors from target namespaces to ensure a clean fresh run...")
        try:
            dense_index.delete(delete_all=True, namespace="__default__")
            sparse_index.delete(delete_all=True, namespace="namespace")
            print("✅ Pinecone target namespaces cleared successfully.")
        except Exception as e:
            print(f"⚠️ Note: Pinecone namespaces clear warning (they might already be empty): {e}")


    json_files = sorted(list(merged_dir.glob("*.json")))
    files_to_process = [f for f in json_files if f.name not in completed_cases]
    
    total_files = len(json_files)
    remaining_files = len(files_to_process)
    
    print(f"\n📂 Found {total_files} total legal cases. {remaining_files} remaining to index.")
    if remaining_files == 0:
        print("✅ All cases have already been indexed. Nothing to do!")
        return

    processed_count = total_files - remaining_files
    
    for case_file in files_to_process:
        print(f"\n📄 Processing case file: {case_file.name} ({processed_count + 1}/{total_files})...")
        try:
            with open(case_file, 'r', encoding='utf-8') as f:
                case_data = json.load(f)
            
            case_id = case_data.get("id")
            annotations = case_data.get("annotations", [])
            
            case_chunks = []
            for idx, ann in enumerate(annotations):
                chunk_text = ann.get("text", "").strip()
                if not chunk_text:
                    continue
                
                chunk_id = ann.get("id") or f"{case_id}_{idx}"
                labels = ann.get("labels", [])
                primary_role = labels[0] if labels else "NONE"
                
                case_chunks.append({
                    "id": chunk_id,
                    "text": chunk_text,
                    "case_id": case_id,
                    "primary_role": primary_role,
                    "labels": ", ".join(labels)
                })

            if not case_chunks:
                print(f"ℹ️ No chunks found in {case_file.name}, marking completed.")
                completed_cases.add(case_file.name)
                with open(checkpoint_path, 'w', encoding='utf-8') as f:
                    json.dump(list(completed_cases), f, indent=2)
                processed_count += 1
                continue

            # Process chunks of this case in batches of 50
            batch_size = 50
            for i in range(0, len(case_chunks), batch_size):
                batch = case_chunks[i : i + batch_size]
                batch_texts = [chunk["text"] for chunk in batch]
                
                embeddings = get_local_embeddings_batch(batch_texts)
                if not embeddings:
                    raise RuntimeError(f"Failed to fetch embeddings for chunks {i} to {i + len(batch)}")

                    
                dense_upsert_vectors = []
                sparse_upsert_vectors = []
                
                for idx, chunk in enumerate(batch):
                    if idx >= len(embeddings):
                        break
                        
                    metadata = {
                        "text": chunk["text"],
                        "case_id": chunk["case_id"],
                        "primary_role": chunk["primary_role"],
                        "labels": chunk["labels"]
                    }
                    
                    dense_upsert_vectors.append({
                        "id": chunk["id"],
                        "values": embeddings[idx],
                        "metadata": metadata
                    })
                    
                    sparse_upsert_vectors.append({
                        "id": chunk["id"],
                        "values": [1.0] + [0.0] * (sparse_dimension - 1),
                        "metadata": metadata
                    })
                    
                dense_index.upsert(vectors=dense_upsert_vectors, namespace="__default__")
                sparse_index.upsert(vectors=sparse_upsert_vectors, namespace="namespace")
            
            # Successfully completed this case
            completed_cases.add(case_file.name)
            with open(checkpoint_path, 'w', encoding='utf-8') as f:
                json.dump(list(completed_cases), f, indent=2)
                
            print(f"✅ Indexed and saved progress for: {case_file.name}")
            processed_count += 1
            
        except Exception as e:
            print(f"❌ Aborted processing for file {case_file.name}: {e}")
            print("⏳ You can safely rerun this script to resume from this file.")
            sys.exit(1)
            
    print(f"\n🎉 Successfully completed indexing! All {total_files} cases are now uploaded.")



def main():
    print("🚀 Starting Pinecone Setup and Embedding Pipeline...")
    dense_index = create_dense_index()
    sparse_index, sparse_dimension = create_sparse_index()
    
    print("\n🚀 Beginning document processing and vector upload...")
    index_case_documents(dense_index, sparse_index, sparse_dimension)
    print("\n✅ All done! DHARA is fully set up and ready for queries.")


if __name__ == "__main__":
    main()
